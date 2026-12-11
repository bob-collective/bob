import { Transaction } from '@scure/btc-signer';
import { BitcoinSigner } from '../types';
import { base64, hex } from '@scure/base';
import { completeSenderInputs } from '../utils/sender-inputs';

interface ReownWalletProvider {
    signPSBT: (params: {
        psbt: string;
        broadcast: boolean;
        signInputs: Array<{ index: number; address: string; sighashTypes: number[] }>;
    }) => Promise<{ psbt: string }>;
    /** Reown's `BitcoinConnector` has it: the source of a nested SegWit sender's public key. */
    getAccountAddresses?: () => Promise<Array<{ address: string; publicKey?: string }>>;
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
                const accounts = (await this.walletProvider.getAccountAddresses?.()) ?? [];

                return accounts.find(({ address }) => address === this.userAddress)?.publicKey;
            },
        });
        const unsignedTx = Transaction.fromPSBT(hex.decode(completedPsbtHex));

        // Determine how many inputs to sign
        const inputLength = unsignedTx.inputsLength;
        const inputsToSign = Array.from({ length: inputLength }, (_, i) => i);

        // Use Reown's signPSBT method
        const result = await this.walletProvider.signPSBT({
            psbt: base64.encode(unsignedTx.toPSBT()),
            broadcast: false,
            signInputs: inputsToSign.map((input) => ({ index: input, address: this.userAddress, sighashTypes: [0] })),
        });

        // Finalize and return hex
        const signedTx = Transaction.fromPSBT(base64.decode(result.psbt));
        if (!signedTx.isFinal) {
            signedTx.finalize();
        }
        return signedTx.hex;
    }
}
