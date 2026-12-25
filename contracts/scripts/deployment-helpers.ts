import type { HardhatEthers } from "@nomicfoundation/hardhat-ethers/types";
import { MaxUint256, parseUnits, type BaseContract } from "ethers";

export async function deployContract(ethers: HardhatEthers, name: string, ...args: unknown[]) {
  const contract = await ethers.deployContract(name, args);
  await contract.waitForDeployment();
  console.log(name, await contract.getAddress());
  return contract;
}

export async function deployDeFi(
  ethers: HardhatEthers,
  bounty: string,
  cash: string,
  admin: string,
) {
  if (bounty === cash) throw new Error("Token addresses must differ");
  for (const [address, decimals] of [[bounty, 18n], [cash, 6n]] as const) {
    const token = new ethers.Contract(
      address,
      ["function decimals() view returns (uint8)"],
      ethers.provider,
    );
    if ((await token.decimals()) !== decimals) {
      throw new Error("Unexpected decimals for " + address);
    }
  }

  const factory = await deployContract(ethers, "AMMFactory");
  await (await factory.createPair(bounty, cash)).wait();
  const pair = await ethers.getContractAt("AMMPair", await factory.getPair(bounty, cash));
  const router = await deployContract(ethers, "AMMRouter", factory.target);
  const staking = await deployContract(ethers, "Staking", bounty, 1000, admin);

  return { AMMFactory: factory, AMMPair: pair, AMMRouter: router, Staking: staking };
}

export async function seedDeFi(
  bounty: Awaited<ReturnType<typeof deployContract>>,
  cash: Awaited<ReturnType<typeof deployContract>>,
  { AMMRouter: router, Staking: staking }: Awaited<ReturnType<typeof deployDeFi>>,
  deadline = MaxUint256,
) {
  const bountyLiquidity = parseUnits("1000", 18);
  const cashLiquidity = parseUnits("1000", 6);
  const rewards = parseUnits("100", 18);
  await (await bounty.approve(router.target, bountyLiquidity)).wait();
  await (await cash.approve(router.target, cashLiquidity)).wait();
  await (
    await router.addLiquidity(
      bounty.target,
      cash.target,
      bountyLiquidity,
      cashLiquidity,
      0n,
      0n,
      deadline,
    )
  ).wait();
  await (await bounty.approve(staking.target, rewards)).wait();
  await (await staking.fundRewards(rewards)).wait();
}

export async function exportContracts(contracts: Record<string, BaseContract>) {
  const exports: Record<string, { address: string; abi: unknown }> = {};
  for (const [name, contract] of Object.entries(contracts)) {
    exports[name] = {
      address: await contract.getAddress(),
      abi: JSON.parse(contract.interface.formatJson()),
    };
  }
  return exports;
}
