import { Address, NETWORK, OutScript, p2sh, p2wpkh, RawTx, TEST_NETWORK, Transaction } from '@scure/btc-signer';
import { hex } from '@scure/base';
import { AddressInfo, AddressType, Network } from 'bitcoin-address-validation';
import { EsploraClient } from '../../esplora';
import { getAddressInfo } from '../../wallet';

type PsbtInput = ReturnType<Transaction['getInput']>;

type Sender = {
    type: AddressType.p2sh | AddressType.p2pkh;
    chain: Network;
    network: typeof NETWORK;
    script: Uint8Array;
};

export interface CompleteSenderInputsOptions {
    /** The sender address the Gateway built the PSBT from. */
    address: string;
    /**
     * The sender's compressed public key, or a function resolving it. Only a nested SegWit (P2SH-P2WPKH) sender needs
     * one, so a function is called for no other. Without one, that sender's PSBT comes back as given: Reown's
     * WalletConnect connector reports no public key, and its wallet may fill in the redeem script itself.
     */
    publicKey?: string | (() => Promise<string | undefined>);
    /**
     * Fetches the raw hex of a legacy (P2PKH) input's parent transaction. Defaults to the BOB Esplora of the address's
     * network, giving up after 10 seconds; pass one on signet or regtest, whose legacy addresses read as testnet.
     */
    fetchParentTxHex?: (txid: string) => Promise<string>;
}

const COMPRESSED_PUBLIC_KEY = /^0[23][0-9a-f]{64}$/i;

/** How long the default fetcher waits for a parent transaction: the order exists and the wallet has not been asked. */
const PARENT_TX_TIMEOUT_MS = 10_000;

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

function resolveSender(address: string): Sender | undefined {
    let info: AddressInfo;

    try {
        info = getAddressInfo(address, false);
    } catch {
        return undefined;
    }

    if (info.type !== AddressType.p2sh && info.type !== AddressType.p2pkh) return undefined;

    const network = info.network === Network.mainnet ? NETWORK : TEST_NETWORK;

    return {
        type: info.type,
        chain: info.network,
        network,
        script: OutScript.encode(Address(network).decode(address)),
    };
}

function assertSpendsSender(script: Uint8Array | undefined, sender: Sender, index: number): void {
    if (!script || !sameBytes(script, sender.script)) {
        throw new Error(`Input ${index} does not spend the sender address`);
    }
}

function nestedSegwitRedeemScript(sender: Sender, publicKey: string): Uint8Array {
    if (!COMPRESSED_PUBLIC_KEY.test(publicKey)) {
        throw new Error('The nested SegWit sender has no compressed public key');
    }

    const payment = p2wpkh(hex.decode(publicKey), sender.network);

    // A P2SH address can wrap any script: only one that matches this key's P2WPKH is one the wallet can sign for.
    if (!sameBytes(p2sh(payment, sender.network).script, sender.script)) {
        throw new Error('The public key does not derive the sender address');
    }

    return payment.script;
}

function addRedeemScripts(tx: Transaction, sender: Sender, publicKey: string): boolean {
    const redeemScript = nestedSegwitRedeemScript(sender, publicKey);
    let changed = false;

    for (let index = 0; index < tx.inputsLength; index++) {
        const input = tx.getInput(index);

        // The Gateway gives a nested SegWit input only `witness_utxo`: an attached parent would reach the wallet unverified.
        if (input.nonWitnessUtxo) throw new Error(`Input ${index} carries a parent transaction`);

        assertSpendsSender(input.witnessUtxo?.script, sender, index);

        if (input.redeemScript) {
            if (!sameBytes(input.redeemScript, redeemScript)) {
                throw new Error(`Input ${index} carries another redeem script`);
            }

            continue;
        }

        tx.updateInput(index, { redeemScript });
        changed = true;
    }

    return changed;
}

type ParentOutpoint = { index: number; txid: string; vout: number; witnessUtxo: PsbtInput['witnessUtxo'] };

function assertParentMatches(
    raw: Uint8Array,
    { index, txid, vout, witnessUtxo }: ParentOutpoint,
    sender: Sender
): void {
    const parent = Transaction.fromRaw(raw, {
        allowUnknownInputs: true,
        allowUnknownOutputs: true,
        disableScriptCheck: true,
    });

    // `@scure/btc-signer` checks the hash only for a signed parent.
    if (!parent.isFinal || parent.id !== txid) {
        throw new Error(`The parent of input ${index} does not hash to its txid`);
    }
    if (vout >= parent.outputsLength) throw new Error(`The parent of input ${index} has no output ${vout}`);

    const output = parent.getOutput(vout);

    assertSpendsSender(output.script, sender, index);

    if (witnessUtxo && witnessUtxo.amount !== output.amount) {
        throw new Error(`The parent of input ${index} disagrees with the Gateway's previous output`);
    }
}

async function addParentTransactions(
    tx: Transaction,
    sender: Sender,
    fetchParentTxHex: (txid: string) => Promise<string>
): Promise<boolean> {
    const pending: ParentOutpoint[] = [];

    for (let index = 0; index < tx.inputsLength; index++) {
        const input = tx.getInput(index);

        if (!input.txid || input.index === undefined) throw new Error(`Input ${index} has no outpoint`);
        if (input.witnessUtxo) assertSpendsSender(input.witnessUtxo.script, sender, index);

        const outpoint = { index, txid: hex.encode(input.txid), vout: input.index, witnessUtxo: input.witnessUtxo };

        if (input.nonWitnessUtxo) assertParentMatches(RawTx.encode(input.nonWitnessUtxo), outpoint, sender);
        else pending.push(outpoint);
    }

    if (!pending.length) return false;

    const txids = [...new Set(pending.map(({ txid }) => txid))];
    const parents = new Map(
        await Promise.all(txids.map(async (txid) => [txid, hex.decode(await fetchParentTxHex(txid))] as const))
    );

    for (const outpoint of pending) {
        const raw = parents.get(outpoint.txid);

        if (!raw) throw new Error(`No parent transaction for input ${outpoint.index}`);

        assertParentMatches(raw, outpoint, sender);
        tx.updateInput(outpoint.index, { nonWitnessUtxo: raw });
    }

    return true;
}

async function fetchParentTxHexFromEsplora(esploraClient: EsploraClient, txid: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(
        () =>
            controller.abort(
                new Error(`Esplora did not return parent transaction ${txid} within ${PARENT_TX_TIMEOUT_MS} ms`)
            ),
        PARENT_TX_TIMEOUT_MS
    );

    try {
        return await esploraClient.getTransactionHex(txid, { signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Completes the inputs of a Gateway onramp PSBT for a nested SegWit (P2SH-P2WPKH) or legacy (P2PKH) sender, before a
 * wallet signs it. The Gateway builds the PSBT from the sender's address and gives each input only `witnessUtxo`
 * (bob-gateway `crates/intents/src/psbt.rs`, `GatewayPsbt::funded`), while BIP 174 has a nested SegWit input carry its
 * `redeemScript`, which only the sender's public key yields, and a legacy input carry `nonWitnessUtxo`, its whole
 * parent transaction. Wallets refuse to sign without them.
 *
 * Returns `psbtHex` itself for every other address type, for a nested SegWit sender with no public key (unchecked:
 * there is nothing to add), and for a PSBT that needs nothing. Whenever it adds data, it throws rather than hand a
 * wallet an input that does not spend the sender, or a parent transaction that does not hash to its outpoint.
 *
 * @param psbtHex The hex-encoded PSBT of a Gateway onramp order.
 * @returns The hex-encoded PSBT, completed.
 *
 * @example
 * ```typescript
 * const psbtHex = await completeSenderInputs(order.onramp.psbtHex, { address, publicKey });
 * ```
 */
export async function completeSenderInputs(
    psbtHex: string,
    { address, publicKey, fetchParentTxHex }: CompleteSenderInputsOptions
): Promise<string> {
    const sender = resolveSender(address);

    if (!sender) return psbtHex;

    const tx = Transaction.fromPSBT(hex.decode(psbtHex));
    let changed: boolean;

    if (sender.type === AddressType.p2sh) {
        const key = typeof publicKey === 'function' ? await publicKey() : publicKey;

        if (!key) return psbtHex;

        changed = addRedeemScripts(tx, sender, key);
    } else {
        const esploraClient = new EsploraClient(sender.chain);

        changed = await addParentTransactions(
            tx,
            sender,
            fetchParentTxHex ?? ((txid) => fetchParentTxHexFromEsplora(esploraClient, txid))
        );
    }

    return changed ? hex.encode(tx.toPSBT()) : psbtHex;
}
