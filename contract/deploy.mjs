import "dotenv/config";
import fs from "fs";
import path from "path";
import { ethers } from "ethers";

// RPC и ключ
const RPC = process.env.SEPOLIA_RPC_URL;
const PK = process.env.DEPLOYER_PRIVATE_KEY;

if (!RPC) throw new Error("Missing SEPOLIA_RPC_URL in .env");
if (!PK) throw new Error("Missing DEPLOYER_PRIVATE_KEY in .env");

// подключение
const provider = new ethers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PK, provider);

// диагностика
console.log("Network:", await provider.getNetwork());
console.log("Deployer:", wallet.address);
console.log(
  "Balance (ETH):",
  ethers.formatEther(await provider.getBalance(wallet.address))
);

// путь к контракту
const artifactPath = path.resolve(
  "artifacts",
  "contracts",
  "ProofVault.sol",
  "ProofVault.json"
);

// читаем контракт
const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
const { abi, bytecode } = artifact;

// деплой
console.log("Deploying...");

const factory = new ethers.ContractFactory(abi, bytecode, wallet);

const contract = await factory.deploy();

await contract.waitForDeployment();

console.log("Contract deployed at:", await contract.getAddress());
