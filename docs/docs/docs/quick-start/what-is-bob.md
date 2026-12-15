---
sidebar_position: 1
description: "The BOB Hybrid Chain in 30 seconds: EVM smart contracts, Ethereum settlement, and the roadmap for a BitVM Bitcoin bridge and Bitcoin finality."
---

# What is the BOB Hybrid Chain?

The BOB Hybrid Chain is an [EVM-compatible rollup built on the OP Stack](/docs/bob-chain/hybrid-chain#under-the-hood-op-stack). It runs Ethereum smart contracts, with a [hybrid architecture](/docs/bob-chain/stack-overview#bob-hybrid-chain) designed to connect that programmability to Bitcoin.

## In 30 seconds

- **Today:** transaction data is published to [Ethereum blobs](/docs/bob-chain/hybrid-chain#under-the-hood-op-stack). State proposals settle on Ethereum using [Kailua](/docs/bob-chain/hybrid-chain#under-the-hood-kailua): optimistic proposals with ZK proofs for disputes, or validity proofs submitted directly.
- **Bitcoin roadmap:** the [BitVM bridge](/docs/bitvm) is in testnet, not live on mainnet. Its fraud-proof design assumes at least one honest, online verifier. [Bitcoin-staked finality](/docs/bob-chain/hybrid-chain#bitcoin-finality) remains in R&D.
- **For builders:** deploy EVM contracts for [trading, lending and payments](/docs/bob-chain/#use-cases), or use the [BTC light client](/docs/bob-chain/relay) to verify Bitcoin transaction inclusion.

Use mainnet for production or BOB Sepolia for testing; both networks' RPC endpoints, chain IDs and gas tokens are on the [Networks page](/docs/user-hub/networks).

For native BTC swap integrations, see the separate [BOB Gateway documentation](https://docs.gobob.xyz/).

## Next Steps

- [Connect Wallet & Bridge Assets](./connect-wallet)
- [Make Your First Transaction](./first-transaction.md)
