# LifeArchive — Web3 Proof Vault (Base Sepolia)

Client-side encryption (AES-GCM) + IPFS encrypted storage + on-chain proof (SHA-256).

## What it proves
- Proof-of-existence (document existed by the block timestamp)
- Integrity (same file -> same hash)

## What it DOES NOT prove
- Official authenticity of the document
- Identity of the issuer
- That another party signed it (unless they sign too)

## Stack
- Solidity + Hardhat
- Vite + ethers
- IPFS via web3.storage (encrypted blobs only)
