import { base64, hex } from '@scure/base';
import * as btc from '@scure/btc-signer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EsploraClient } from '../src/esplora';
import { ReownWalletAdapter } from '../src/gateway';

// Private key 1, and its nested SegWit, legacy and native SegWit addresses.
const PRIVATE_KEY = hex.decode('0000000000000000000000000000000000000000000000000000000000000001');
const PUBLIC_KEY = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';
const NESTED_ADDRESS = '3JvL6Ymt8MVWiCNHC7oWU6nLeHNJKLZGLN';
const LEGACY_ADDRESS = '1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH';
const NATIVE_ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const TAPROOT_INTERNAL_KEY = hex.decode(PUBLIC_KEY).subarray(1);
const TAPROOT_ADDRESS = btc.p2tr(TAPROOT_INTERNAL_KEY).address!;
// Private key 2.
const OTHER_PUBLIC_KEY = '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5';

function scriptOf(address: string): Uint8Array {
    return btc.OutScript.encode(btc.Address(btc.NETWORK).decode(address));
}

function gatewayPsbtHex(address: string, txid: string, amount: bigint, tapInternalKey?: Uint8Array): string {
    const tx = new btc.Transaction();

    tx.addInput({ txid, index: 0, witnessUtxo: { script: scriptOf(address), amount }, tapInternalKey });
    tx.addOutputAddress(NATIVE_ADDRESS, 50_000n);

    return hex.encode(tx.toPSBT());
}

function walletProvider(accounts?: Array<{ address: string; publicKey?: string }>) {
    const received: btc.Transaction[] = [];
    // Signs only with the sighash types it is allowed, as OKX, Unisat and Leather do.
    const signPSBT = vi.fn(
        async ({ psbt, signInputs }: { psbt: string; signInputs: Array<{ sighashTypes: number[] }> }) => {
            const tx = btc.Transaction.fromPSBT(base64.decode(psbt));

            received.push(btc.Transaction.fromPSBT(base64.decode(psbt)));
            tx.sign(PRIVATE_KEY, signInputs[0].sighashTypes);

            return { psbt: base64.encode(tx.toPSBT()) };
        }
    );
    const getAccountAddresses = vi.fn(async () => accounts ?? []);

    return {
        received,
        signPSBT,
        getAccountAddresses,
        provider: accounts ? { signPSBT, getAccountAddresses } : { signPSBT },
    };
}

describe('ReownWalletAdapter', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("signs a nested SegWit sender's PSBT with the redeem script from the wallet's public key", async () => {
        const wallet = walletProvider([
            { address: NATIVE_ADDRESS, publicKey: OTHER_PUBLIC_KEY },
            { address: NESTED_ADDRESS, publicKey: PUBLIC_KEY },
        ]);
        const adapter = new ReownWalletAdapter(wallet.provider, NESTED_ADDRESS);

        const signed = btc.Transaction.fromRaw(
            hex.decode(await adapter.signAllInputs(gatewayPsbtHex(NESTED_ADDRESS, 'aa'.repeat(32), 60_000n))),
            { allowUnknownOutputs: true }
        );

        expect(wallet.received[0].getInput(0).redeemScript).toEqual(btc.p2wpkh(hex.decode(PUBLIC_KEY)).script);
        expect(signed.isFinal).toBe(true);
    });

    it("hands the wallet a nested SegWit sender's PSBT as the Gateway built it when the wallet gives no public key", async () => {
        const wallet = walletProvider();
        const adapter = new ReownWalletAdapter(wallet.provider, NESTED_ADDRESS);

        // The test wallet cannot sign without the redeem script; one that fills it in itself could.
        await adapter.signAllInputs(gatewayPsbtHex(NESTED_ADDRESS, 'aa'.repeat(32), 60_000n)).catch(() => undefined);

        expect(wallet.signPSBT).toHaveBeenCalledTimes(1);
        expect(wallet.received[0].getInput(0).redeemScript).toBeUndefined();
    });

    it("hands the wallet a nested SegWit sender's PSBT as the Gateway built it when the key lookup rejects", async () => {
        const wallet = walletProvider([]);
        const getAccountAddresses = vi.fn(() =>
            Promise.reject(new Error('Method getAccountAddresses is not supported'))
        );
        const adapter = new ReownWalletAdapter({ signPSBT: wallet.signPSBT, getAccountAddresses }, NESTED_ADDRESS);

        // The test wallet cannot sign without the redeem script; one that fills it in itself could.
        await adapter.signAllInputs(gatewayPsbtHex(NESTED_ADDRESS, 'aa'.repeat(32), 60_000n)).catch(() => undefined);

        expect(getAccountAddresses).toHaveBeenCalledTimes(1);
        expect(wallet.signPSBT).toHaveBeenCalledTimes(1);
        expect(wallet.received[0].getInput(0).redeemScript).toBeUndefined();
    });

    it("signs a legacy sender's PSBT with each parent transaction from Esplora", async () => {
        const parent = new btc.Transaction();

        parent.addInput({
            txid: '11'.repeat(32),
            index: 0,
            witnessUtxo: { script: btc.p2wpkh(hex.decode(PUBLIC_KEY)).script, amount: 10_000_000n },
        });
        parent.addOutput({ script: scriptOf(LEGACY_ADDRESS), amount: 60_000n });
        parent.sign(PRIVATE_KEY);
        parent.finalize();

        const getTransactionHex = vi.spyOn(EsploraClient.prototype, 'getTransactionHex').mockResolvedValue(parent.hex);
        const wallet = walletProvider([]);
        const adapter = new ReownWalletAdapter(wallet.provider, LEGACY_ADDRESS);

        await adapter.signAllInputs(gatewayPsbtHex(LEGACY_ADDRESS, parent.id, 60_000n));

        expect(getTransactionHex).toHaveBeenCalledWith(parent.id, { signal: expect.any(AbortSignal) });
        expect(hex.encode(btc.RawTx.encode(wallet.received[0].getInput(0).nonWitnessUtxo!))).toBe(parent.hex);
        expect(wallet.getAccountAddresses).not.toHaveBeenCalled();
    });

    it('asks a native SegWit sender wallet for nothing but its signature', async () => {
        const wallet = walletProvider([{ address: NATIVE_ADDRESS, publicKey: PUBLIC_KEY }]);
        const adapter = new ReownWalletAdapter(wallet.provider, NATIVE_ADDRESS);

        await adapter.signAllInputs(gatewayPsbtHex(NATIVE_ADDRESS, 'aa'.repeat(32), 60_000n));

        expect(wallet.getAccountAddresses).not.toHaveBeenCalled();
        expect(wallet.received[0].getInput(0).redeemScript).toBeUndefined();
        expect(wallet.received[0].getInput(0).nonWitnessUtxo).toBeUndefined();
    });

    it("signs a Taproot sender's PSBT with the default sighash", async () => {
        const wallet = walletProvider([]);
        const adapter = new ReownWalletAdapter(wallet.provider, TAPROOT_ADDRESS);

        const signed = btc.Transaction.fromRaw(
            hex.decode(
                await adapter.signAllInputs(
                    gatewayPsbtHex(TAPROOT_ADDRESS, 'aa'.repeat(32), 60_000n, TAPROOT_INTERNAL_KEY)
                )
            ),
            { allowUnknownOutputs: true }
        );

        expect(wallet.signPSBT.mock.calls[0][0].signInputs[0].sighashTypes).toEqual([btc.SigHash.DEFAULT]);
        expect(signed.isFinal).toBe(true);
    });

    it('stops a legacy sender before the wallet signs when Esplora does not return a parent in time', async () => {
        vi.useFakeTimers();
        vi.spyOn(EsploraClient.prototype, 'getTransactionHex').mockImplementation(
            (_txid, init) =>
                new Promise((_resolve, reject) =>
                    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
                )
        );

        const wallet = walletProvider([]);
        const adapter = new ReownWalletAdapter(wallet.provider, LEGACY_ADDRESS);
        // Settled into a value up front, so a rejection while timers advance is not unhandled.
        const result = adapter
            .signAllInputs(gatewayPsbtHex(LEGACY_ADDRESS, 'aa'.repeat(32), 60_000n))
            .catch((thrown: unknown) => thrown);

        await vi.advanceTimersByTimeAsync(10_000);

        expect(await result).toEqual(
            new Error(`Esplora did not return parent transaction ${'aa'.repeat(32)} within 10000 ms`)
        );
        expect(wallet.signPSBT).not.toHaveBeenCalled();
    });
});
