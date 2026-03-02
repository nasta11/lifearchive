import { ethers } from "ethers";
import artifact from "../abi.json";

const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS;
const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || "11155111");

export async function getContract() {
  if (!window.ethereum) throw new Error("MetaMask не найден");

  if (!CONTRACT_ADDRESS) throw new Error("VITE_CONTRACT_ADDRESS пустой в .env");

  const provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);

  const network = await provider.getNetwork();
  const currentChainId = Number(network.chainId);

  if (currentChainId !== CHAIN_ID) {
    throw new Error(`Неверная сеть. Сейчас ${currentChainId}, нужно ${CHAIN_ID} (Sepolia).`);
  }

  const signer = await provider.getSigner();
  return new ethers.Contract(CONTRACT_ADDRESS, artifact.abi, signer);
}
