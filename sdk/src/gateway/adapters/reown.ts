import { SigHash, Transaction } from '@scure/btc-signer';
import { BitcoinSigner } from '../types';
import { base64, hex } from '@scure/base';
import { AddressType } from 'bitcoin-address-validation';
import { completeSenderInputs } from '../utils/sender-inputs';
import { getAddressInfo } from '../../wallet';

interface ReownWalletProvider {
    signPSBT: (params: {
        psbt: string;
        broadcast: boolean;
        signInputs: Array<{ index: number; address: string; sighashTypes: number[] }>;
    }) => Promise<{ psbt: string }>;
    /** Reown's `BitcoinConnector` has it: the source of a nested SegWit sender's public key. */
    getAccountAddresses?: () => Promise<Array<{ address: string; publicKey?: string }>>;
}

/**
 * Connectors such as OKX, Unisat and Leather pass `sighashTypes` on as the wallet's allowlist. The Gateway PSBT sets no
 * sighash, so a Taproot input signs with `SIGHASH_DEFAULT` and every other input type with `SIGHASH_ALL`.
 */
function sighashTypesFor(address: string): number[] {
    let type: AddressType | undefined;

    try {
        type = getAddressInfo(address, false).type;
    } catch {
        type = undefined;
    }

    return type === AddressType.p2tr ? [SigHash.DEFAULT] : [SigHash.ALL];
}

export class ReownWalletAdapter implements BitcoinSigner {
    walletProvider: ReownWalletProvider;
    userAddress: string;

    constructor(walletProvider: ReownWalletProvider, userAddress: string) {
        this.walletProvider = walletProvider;
        this.userAddress = userAddress;
    }

    async signAllInputs(psbtHex: string): Promise<string> {
        const completedPsbtHex = await completeSenderInputs(psbtHex, {
            address: this.userAddress,
            publicKey: async () => {
                let accounts: Array<{ address: string; publicKey?: string }>;

                try {
                    accounts = (await this.walletProvider.getAccountAddresses?.()) ?? [];
                } catch {
                    // Reown's WalletConnect connector rejects the lookup when the session did not negotiate it. With no
                    // key the wallet gets the PSBT as the Gateway built it, as it did before this lookup existed.
                    return undefined;
                }

                return accounts.find(({ address }) => address === this.userAddress)?.publicKey;
            },
        });
        const unsignedTx = Transaction.fromPSBT(hex.decode(completedPsbtHex));

        const sighashTypes = sighashTypesFor(this.userAddress);

        // Determine how many inputs to sign
        const inputLength = unsignedTx.inputsLength;
        const inputsToSign = Array.from({ length: inputLength }, (_, i) => i);

        // Use Reown's signPSBT method
        const result = await this.walletProvider.signPSBT({
            psbt: base64.encode(unsignedTx.toPSBT()),
            broadcast: false,
            signInputs: inputsToSign.map((input) => ({ index: input, address: this.userAddress, sighashTypes })),
        });

        // Finalize and return hex
        const signedTx = Transaction.fromPSBT(base64.decode(result.psbt));
        if (!signedTx.isFinal) {
            signedTx.finalize();
        }
        return signedTx.hex;
    }
}
