import { hex } from '@scure/base';
import * as btc from '@scure/btc-signer';
import { describe, expect, it, vi } from 'vitest';
import { EsploraClient } from '../src/esplora';
import { completeSenderInputs } from '../src/gateway';

// Private key 1. Its published addresses are 3JvL6Ymt… (nested SegWit), 1BgGZ9tc… (legacy) and bc1qw508…, the BIP 173
// example, whose witness program 751e76e8… makes the nested SegWit redeem script `0014` + that program.
const PRIVATE_KEY = hex.decode('0000000000000000000000000000000000000000000000000000000000000001');
const PUBLIC_KEY = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';
const NESTED_ADDRESS = '3JvL6Ymt8MVWiCNHC7oWU6nLeHNJKLZGLN';
const LEGACY_ADDRESS = '1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH';
const NATIVE_ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const TAPROOT_ADDRESS = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr';
const EXPECTED_REDEEM_SCRIPT = '0014751e76e8199196d454941c45d1b3a323f1433bd6';
// Private key 2.
const OTHER_PUBLIC_KEY = '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5';

function scriptOf(address: string): Uint8Array {
    return btc.OutScript.encode(btc.Address(btc.NETWORK).decode(address));
}

type Outpoint = { txid: string; index: number; amount: bigint; script?: Uint8Array };

function gatewayPsbt(address: string, outpoints: Outpoint[]): btc.Transaction {
    const tx = new btc.Transaction();

    for (const { txid, index, amount, script = scriptOf(address) } of outpoints) {
        tx.addInput({ txid, index, witnessUtxo: { script, amount } });
    }

    tx.addOutputAddress(NATIVE_ADDRESS, 50_000n);

    return tx;
}

function psbtHexOf(tx: btc.Transaction): string {
    return hex.encode(tx.toPSBT());
}

function signAndFinalize(psbtHex: string): btc.Transaction {
    const tx = btc.Transaction.fromPSBT(hex.decode(psbtHex));

    tx.sign(PRIVATE_KEY);
    tx.finalize();

    return tx;
}

function parentPaying(
    outputs: { script: Uint8Array; amount: bigint }[],
    fundingTxid = '11'.repeat(32)
): btc.Transaction {
    const funding = btc.p2wpkh(hex.decode(PUBLIC_KEY));
    const parent = new btc.Transaction();

    parent.addInput({ txid: fundingTxid, index: 0, witnessUtxo: { script: funding.script, amount: 10_000_000n } });

    for (const output of outputs) parent.addOutput(output);

    parent.sign(PRIVATE_KEY);
    parent.finalize();

    return parent;
}

function fetchFrom(parents: btc.Transaction[]) {
    return vi.fn(async (txid: string) => {
        const parent = parents.find(({ id }) => id === txid);

        if (!parent) throw new Error(`unexpected txid ${txid}`);

        return parent.hex;
    });
}

const unusedFetch = () => Promise.reject(new Error('no parent should be fetched'));

describe('completeSenderInputs', () => {
    describe('nested SegWit sender', () => {
        it('adds the redeem script to every input, and the PSBT then signs and finalizes', async () => {
            const psbtHex = psbtHexOf(
                gatewayPsbt(NESTED_ADDRESS, [
                    { txid: 'aa'.repeat(32), index: 0, amount: 60_000n },
                    { txid: 'bb'.repeat(32), index: 3, amount: 40_000n },
                ])
            );

            const completed = await completeSenderInputs(psbtHex, {
                address: NESTED_ADDRESS,
                publicKey: PUBLIC_KEY,
                fetchParentTxHex: unusedFetch,
            });
            const tx = btc.Transaction.fromPSBT(hex.decode(completed));

            expect([0, 1].map((index) => hex.encode(tx.getInput(index).redeemScript ?? new Uint8Array()))).toEqual([
                EXPECTED_REDEEM_SCRIPT,
                EXPECTED_REDEEM_SCRIPT,
            ]);
            expect(signAndFinalize(completed).isFinal).toBe(true);
        });

        it('resolves a public key function, and calls it once', async () => {
            const psbtHex = psbtHexOf(
                gatewayPsbt(NESTED_ADDRESS, [{ txid: 'aa'.repeat(32), index: 0, amount: 60_000n }])
            );
            const publicKey = vi.fn(async () => PUBLIC_KEY);

            const completed = await completeSenderInputs(psbtHex, { address: NESTED_ADDRESS, publicKey });

            expect(publicKey).toHaveBeenCalledTimes(1);
            expect(hex.encode(btc.Transaction.fromPSBT(hex.decode(completed)).getInput(0).redeemScript!)).toBe(
                EXPECTED_REDEEM_SCRIPT
            );
        });

        it('refuses a public key that does not derive the sender address', async () => {
            const psbtHex = psbtHexOf(
                gatewayPsbt(NESTED_ADDRESS, [{ txid: 'aa'.repeat(32), index: 0, amount: 60_000n }])
            );

            await expect(
                completeSenderInputs(psbtHex, { address: NESTED_ADDRESS, publicKey: OTHER_PUBLIC_KEY })
            ).rejects.toThrow('The public key does not derive the sender address');
        });

        it.each([
            ['no key', undefined],
            ['an empty key', ''],
            ['a key function resolving none', async () => undefined],
        ])('returns the PSBT as given with %s', async (_, publicKey) => {
            const psbtHex = psbtHexOf(
                gatewayPsbt(NESTED_ADDRESS, [{ txid: 'aa'.repeat(32), index: 0, amount: 60_000n }])
            );

            await expect(completeSenderInputs(psbtHex, { address: NESTED_ADDRESS, publicKey })).resolves.toBe(psbtHex);
        });

        it.each([
            ['x-only', PUBLIC_KEY.slice(2)],
            ['uncompressed', `04${'11'.repeat(64)}`],
        ])('refuses a %s public key', async (_, publicKey) => {
            const psbtHex = psbtHexOf(
                gatewayPsbt(NESTED_ADDRESS, [{ txid: 'aa'.repeat(32), index: 0, amount: 60_000n }])
            );

            await expect(completeSenderInputs(psbtHex, { address: NESTED_ADDRESS, publicKey })).rejects.toThrow(
                'The nested SegWit sender has no compressed public key'
            );
        });

        it('refuses an input that spends another address', async () => {
            const psbtHex = psbtHexOf(
                gatewayPsbt(NESTED_ADDRESS, [
                    { txid: 'aa'.repeat(32), index: 0, amount: 60_000n },
                    { txid: 'bb'.repeat(32), index: 0, amount: 40_000n, script: scriptOf(NATIVE_ADDRESS) },
                ])
            );

            await expect(
                completeSenderInputs(psbtHex, { address: NESTED_ADDRESS, publicKey: PUBLIC_KEY })
            ).rejects.toThrow('Input 1 does not spend the sender address');
        });

        it('refuses an input with no previous output', async () => {
            const tx = new btc.Transaction();

            tx.addInput({ txid: 'aa'.repeat(32), index: 0 });
            tx.addOutputAddress(NATIVE_ADDRESS, 50_000n);

            await expect(
                completeSenderInputs(psbtHexOf(tx), { address: NESTED_ADDRESS, publicKey: PUBLIC_KEY })
            ).rejects.toThrow('Input 0 does not spend the sender address');
        });

        it.each([
            ['beside its witness UTXO', true],
            ['alone', false],
        ])('refuses an input carrying a parent transaction %s', async (_, withWitnessUtxo) => {
            const parent = new btc.Transaction();

            parent.addInput({ txid: '44'.repeat(32), index: 0 });
            parent.addOutput({ script: scriptOf(NESTED_ADDRESS), amount: 60_000n });

            const tx = new btc.Transaction();
            const witnessUtxo = withWitnessUtxo ? { script: scriptOf(NESTED_ADDRESS), amount: 60_000n } : undefined;

            tx.addInput({ txid: 'aa'.repeat(32), index: 0, witnessUtxo, nonWitnessUtxo: parent.toBytes(true, false) });
            tx.addOutputAddress(NATIVE_ADDRESS, 50_000n);

            await expect(
                completeSenderInputs(psbtHexOf(tx), { address: NESTED_ADDRESS, publicKey: PUBLIC_KEY })
            ).rejects.toThrow('Input 0 carries a parent transaction');
        });

        it('refuses an input that already carries another redeem script', async () => {
            const unchecked = new btc.Transaction({ disableScriptCheck: true });

            unchecked.addInput({
                txid: 'aa'.repeat(32),
                index: 0,
                witnessUtxo: { script: scriptOf(NESTED_ADDRESS), amount: 60_000n },
                redeemScript: btc.p2wpkh(hex.decode(OTHER_PUBLIC_KEY)).script,
            });
            unchecked.addOutputAddress(NATIVE_ADDRESS, 50_000n);

            await expect(
                completeSenderInputs(psbtHexOf(unchecked), { address: NESTED_ADDRESS, publicKey: PUBLIC_KEY })
            ).rejects.toThrow('Input 0 carries another redeem script');
        });

        it('returns the PSBT as given when every input already carries the redeem script', async () => {
            const tx = gatewayPsbt(NESTED_ADDRESS, [{ txid: 'aa'.repeat(32), index: 0, amount: 60_000n }]);

            tx.updateInput(0, { redeemScript: hex.decode(EXPECTED_REDEEM_SCRIPT) });

            // Upper case, so a re-encoded PSBT would not equal the string given.
            const psbtHex = psbtHexOf(tx).toUpperCase();

            await expect(
                completeSenderInputs(psbtHex, { address: NESTED_ADDRESS, publicKey: PUBLIC_KEY })
            ).resolves.toBe(psbtHex);
        });
    });

    describe('legacy sender', () => {
        it('adds each parent transaction once, and the PSBT then signs and finalizes', async () => {
            const legacy = scriptOf(LEGACY_ADDRESS);
            const parentA = parentPaying([
                { script: legacy, amount: 30_000n },
                { script: legacy, amount: 20_000n },
            ]);
            const parentB = parentPaying([{ script: legacy, amount: 70_000n }], '22'.repeat(32));
            const psbtHex = psbtHexOf(
                gatewayPsbt(LEGACY_ADDRESS, [
                    { txid: parentA.id, index: 0, amount: 30_000n },
                    { txid: parentA.id, index: 1, amount: 20_000n },
                    { txid: parentB.id, index: 0, amount: 70_000n },
                ])
            );
            const fetchParentTxHex = fetchFrom([parentA, parentB]);

            const completed = await completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS, fetchParentTxHex });
            const tx = btc.Transaction.fromPSBT(hex.decode(completed));

            expect(fetchParentTxHex.mock.calls.map(([txid]) => txid).sort()).toEqual([parentA.id, parentB.id].sort());
            expect([0, 1, 2].every((index) => tx.getInput(index).nonWitnessUtxo)).toBe(true);
            expect(signAndFinalize(completed).isFinal).toBe(true);
        });

        it('fetches the parent of an input the Gateway gave no previous output', async () => {
            const parent = parentPaying([{ script: scriptOf(LEGACY_ADDRESS), amount: 60_000n }]);
            const tx = new btc.Transaction();

            tx.addInput({ txid: parent.id, index: 0 });
            tx.addOutputAddress(NATIVE_ADDRESS, 50_000n);

            const fetchParentTxHex = fetchFrom([parent]);
            const completed = await completeSenderInputs(psbtHexOf(tx), { address: LEGACY_ADDRESS, fetchParentTxHex });

            expect(fetchParentTxHex).toHaveBeenCalledTimes(1);
            expect(signAndFinalize(completed).isFinal).toBe(true);
        });

        it('fetches a parent from the BOB Esplora by default', async () => {
            const parent = parentPaying([{ script: scriptOf(LEGACY_ADDRESS), amount: 60_000n }]);
            const psbtHex = psbtHexOf(gatewayPsbt(LEGACY_ADDRESS, [{ txid: parent.id, index: 0, amount: 60_000n }]));
            const getTransactionHex = vi
                .spyOn(EsploraClient.prototype, 'getTransactionHex')
                .mockResolvedValue(parent.hex);

            try {
                const completed = await completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS });

                expect(getTransactionHex).toHaveBeenCalledWith(parent.id, { signal: expect.any(AbortSignal) });
                expect(signAndFinalize(completed).isFinal).toBe(true);
            } finally {
                getTransactionHex.mockRestore();
            }
        });

        it('refuses a parent that does not hash to the outpoint', async () => {
            const legacy = scriptOf(LEGACY_ADDRESS);
            const parent = parentPaying([{ script: legacy, amount: 30_000n }]);
            const impostor = parentPaying([{ script: legacy, amount: 30_000n }], '33'.repeat(32));
            const psbtHex = psbtHexOf(gatewayPsbt(LEGACY_ADDRESS, [{ txid: parent.id, index: 0, amount: 30_000n }]));

            await expect(
                completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS, fetchParentTxHex: async () => impostor.hex })
            ).rejects.toThrow('The parent of input 0 does not hash to its txid');
        });

        it('uses a parent the Gateway already attached once it hashes to the outpoint, without fetching it', async () => {
            const parent = parentPaying([{ script: scriptOf(LEGACY_ADDRESS), amount: 60_000n }]);
            const tx = gatewayPsbt(LEGACY_ADDRESS, [{ txid: parent.id, index: 0, amount: 60_000n }]);
            const fetchParentTxHex = vi.fn(unusedFetch);

            tx.updateInput(0, { nonWitnessUtxo: parent.toBytes(true, true) });

            const psbtHex = psbtHexOf(tx);

            await expect(completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS, fetchParentTxHex })).resolves.toBe(
                psbtHex
            );
            expect(fetchParentTxHex).not.toHaveBeenCalled();
            expect(signAndFinalize(psbtHex).isFinal).toBe(true);
        });

        it('uses an attached parent on an input the Gateway gave no previous output', async () => {
            const parent = parentPaying([{ script: scriptOf(LEGACY_ADDRESS), amount: 60_000n }]);
            const tx = new btc.Transaction();
            const fetchParentTxHex = vi.fn(unusedFetch);

            tx.addInput({ txid: parent.id, index: 0, nonWitnessUtxo: parent.toBytes(true, true) });
            tx.addOutputAddress(NATIVE_ADDRESS, 50_000n);

            const psbtHex = psbtHexOf(tx);

            await expect(completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS, fetchParentTxHex })).resolves.toBe(
                psbtHex
            );
            expect(fetchParentTxHex).not.toHaveBeenCalled();
        });

        it('refuses an attached parent that does not hash to the outpoint', async () => {
            const parent = parentPaying([{ script: scriptOf(LEGACY_ADDRESS), amount: 30_000n }]);
            // Unsigned, so `@scure/btc-signer` accepts it as the parent of any outpoint.
            const impostor = new btc.Transaction();

            impostor.addInput({ txid: '44'.repeat(32), index: 0 });
            impostor.addOutput({ script: scriptOf(LEGACY_ADDRESS), amount: 30_000n });

            const tx = gatewayPsbt(LEGACY_ADDRESS, [{ txid: parent.id, index: 0, amount: 30_000n }]);

            tx.updateInput(0, { nonWitnessUtxo: impostor.toBytes(true, false) });

            await expect(
                completeSenderInputs(psbtHexOf(tx), { address: LEGACY_ADDRESS, fetchParentTxHex: unusedFetch })
            ).rejects.toThrow('The parent of input 0 does not hash to its txid');
        });

        it('refuses a parent whose output amount differs from the Gateway previous output', async () => {
            const parent = parentPaying([{ script: scriptOf(LEGACY_ADDRESS), amount: 29_000n }]);
            const psbtHex = psbtHexOf(gatewayPsbt(LEGACY_ADDRESS, [{ txid: parent.id, index: 0, amount: 30_000n }]));

            await expect(
                completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS, fetchParentTxHex: fetchFrom([parent]) })
            ).rejects.toThrow("The parent of input 0 disagrees with the Gateway's previous output");
        });

        it('refuses a parent output that pays another address', async () => {
            const parent = parentPaying([{ script: scriptOf(NATIVE_ADDRESS), amount: 30_000n }]);
            const psbtHex = psbtHexOf(gatewayPsbt(LEGACY_ADDRESS, [{ txid: parent.id, index: 0, amount: 30_000n }]));

            await expect(
                completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS, fetchParentTxHex: fetchFrom([parent]) })
            ).rejects.toThrow('Input 0 does not spend the sender address');
        });

        it('refuses a Gateway previous output paying another address without fetching its parent', async () => {
            const psbtHex = psbtHexOf(
                gatewayPsbt(LEGACY_ADDRESS, [
                    { txid: 'aa'.repeat(32), index: 0, amount: 30_000n, script: scriptOf(NATIVE_ADDRESS) },
                ])
            );
            const fetchParentTxHex = vi.fn(unusedFetch);

            await expect(completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS, fetchParentTxHex })).rejects.toThrow(
                'Input 0 does not spend the sender address'
            );
            expect(fetchParentTxHex).not.toHaveBeenCalled();
        });

        it('refuses an outpoint past the parent outputs', async () => {
            const parent = parentPaying([{ script: scriptOf(LEGACY_ADDRESS), amount: 30_000n }]);
            const psbtHex = psbtHexOf(gatewayPsbt(LEGACY_ADDRESS, [{ txid: parent.id, index: 1, amount: 30_000n }]));

            await expect(
                completeSenderInputs(psbtHex, { address: LEGACY_ADDRESS, fetchParentTxHex: fetchFrom([parent]) })
            ).rejects.toThrow('The parent of input 0 has no output 1');
        });

        it('passes a failed parent fetch on', async () => {
            const psbtHex = psbtHexOf(
                gatewayPsbt(LEGACY_ADDRESS, [{ txid: 'aa'.repeat(32), index: 0, amount: 30_000n }])
            );
            const failure = new Error('Esplora down');

            await expect(
                completeSenderInputs(psbtHex, {
                    address: LEGACY_ADDRESS,
                    fetchParentTxHex: () => Promise.reject(failure),
                })
            ).rejects.toBe(failure);
        });
    });

    it.each([
        ['native SegWit', NATIVE_ADDRESS],
        ['Taproot', TAPROOT_ADDRESS],
        ['unreadable', 'not-a-real-btc-address'],
    ])('returns a %s sender PSBT as given', async (_, address) => {
        const psbtHex = psbtHexOf(gatewayPsbt(NATIVE_ADDRESS, [{ txid: 'aa'.repeat(32), index: 0, amount: 60_000n }]));
        const publicKey = vi.fn(async () => PUBLIC_KEY);
        const fetchParentTxHex = vi.fn(unusedFetch);

        await expect(completeSenderInputs(psbtHex, { address, publicKey, fetchParentTxHex })).resolves.toBe(psbtHex);
        expect(publicKey).not.toHaveBeenCalled();
        expect(fetchParentTxHex).not.toHaveBeenCalled();
    });
});
