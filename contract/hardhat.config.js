import "dotenv/config";
import "@nomicfoundation/hardhat-ethers";

export default {
  solidity: "0.8.27",
  networks: {
    baseSepolia: {
      type: "http",
      url: process.env.BASE_SEPOLIA_RPC_URL,
      accounts: [process.env.DEPLOYER_PRIVATE_KEY],
      chainId: 84532,
    },
  },
};
