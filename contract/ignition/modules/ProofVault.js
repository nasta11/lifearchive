import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("ProofVaultModule", (m) => {
  const proofVault = m.contract("ProofVault");
  return { proofVault };
});
