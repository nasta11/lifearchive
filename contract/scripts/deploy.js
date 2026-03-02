import hre from "hardhat";

async function main() {
  const { ethers } = hre;

  const [deployer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(deployer.address);

  console.log("Deployer:", deployer.address);
  console.log("Balance (wei):", balance.toString());

  const ProofVault = await ethers.getContractFactory("ProofVault");
  const proofVault = await ProofVault.deploy();

  await proofVault.waitForDeployment();

  console.log("ProofVault deployed to:", await proofVault.getAddress());
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
