import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_OWNER = 101;
const ERR_INVALID_AMOUNT = 102;
const ERR_INVALID_LOCK_PERIOD = 103;
const ERR_INVALID_CONDITION_TYPE = 104;
const ERR_INVALID_CONDITION_PARAM = 105;
const ERR_VAULT_ALREADY_EXISTS = 106;
const ERR_VAULT_NOT_FOUND = 107;
const ERR_INVALID_VAULT_TYPE = 115;
const ERR_INVALID_INTEREST_RATE = 116;
const ERR_INVALID_GRACE_PERIOD = 117;
const ERR_INVALID_LOCATION = 118;
const ERR_INVALID_CURRENCY = 119;
const ERR_INVALID_MIN_DEPOSIT = 110;
const ERR_INVALID_MAX_WITHDRAW = 111;
const ERR_MAX_VAULTS_EXCEEDED = 114;
const ERR_INVALID_UPDATE_PARAM = 113;
const ERR_AUTHORITY_NOT_VERIFIED = 109;
const ERR_WITHDRAW_NOT_ALLOWED = 122;
const ERR_CONDITION_NOT_MET = 123;
const ERR_INVALID_BENEFICIARY = 124;
const ERR_INVALID_THRESHOLD = 125;

interface Vault {
  owner: string;
  balance: number;
  lockPeriod: number;
  conditionType: string;
  conditionParam: number;
  timestamp: number;
  creator: string;
  vaultType: string;
  interestRate: number;
  gracePeriod: number;
  location: string;
  currency: string;
  status: boolean;
  minDeposit: number;
  maxWithdraw: number;
  beneficiary: string | null;
  releaseThreshold: number;
}

interface VaultUpdate {
  updateBalance: number;
  updateLockPeriod: number;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class VaultManagerMock {
  state: {
    nextVaultId: number;
    maxVaults: number;
    creationFee: number;
    authorityContract: string | null;
    vaults: Map<number, Vault>;
    vaultUpdates: Map<number, VaultUpdate>;
    vaultsByOwner: Map<string, number>;
  } = {
    nextVaultId: 0,
    maxVaults: 10000,
    creationFee: 500,
    authorityContract: null,
    vaults: new Map(),
    vaultUpdates: new Map(),
    vaultsByOwner: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];
  contractCaller: string = "STCONTRACT";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextVaultId: 0,
      maxVaults: 10000,
      creationFee: 500,
      authorityContract: null,
      vaults: new Map(),
      vaultUpdates: new Map(),
      vaultsByOwner: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
    this.stxTransfers = [];
    this.contractCaller = "STCONTRACT";
  }

  isVerifiedAuthority(principal: string): Result<boolean> {
    return { ok: true, value: this.authorities.has(principal) };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setCreationFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.creationFee = newFee;
    return { ok: true, value: true };
  }

  createVault(
    lockPeriod: number,
    conditionType: string,
    conditionParam: number,
    vaultType: string,
    interestRate: number,
    gracePeriod: number,
    location: string,
    currency: string,
    minDeposit: number,
    maxWithdraw: number,
    beneficiary: string | null,
    releaseThreshold: number
  ): Result<number> {
    if (this.state.nextVaultId >= this.state.maxVaults) return { ok: false, value: ERR_MAX_VAULTS_EXCEEDED };
    if (lockPeriod <= 0) return { ok: false, value: ERR_INVALID_LOCK_PERIOD };
    if (!["time", "event", "guardian"].includes(conditionType)) return { ok: false, value: ERR_INVALID_CONDITION_TYPE };
    if (conditionParam <= 0) return { ok: false, value: ERR_INVALID_CONDITION_PARAM };
    if (!["emergency", "savings", "inheritance"].includes(vaultType)) return { ok: false, value: ERR_INVALID_VAULT_TYPE };
    if (interestRate > 10) return { ok: false, value: ERR_INVALID_INTEREST_RATE };
    if (gracePeriod > 14) return { ok: false, value: ERR_INVALID_GRACE_PERIOD };
    if (!location || location.length > 100) return { ok: false, value: ERR_INVALID_LOCATION };
    if (!["STX", "SIP10"].includes(currency)) return { ok: false, value: ERR_INVALID_CURRENCY };
    if (minDeposit <= 0) return { ok: false, value: ERR_INVALID_MIN_DEPOSIT };
    if (maxWithdraw <= 0) return { ok: false, value: ERR_INVALID_MAX_WITHDRAW };
    if (beneficiary && beneficiary === this.caller) return { ok: false, value: ERR_INVALID_BENEFICIARY };
    if (releaseThreshold <= 0 || releaseThreshold > 100) return { ok: false, value: ERR_INVALID_THRESHOLD };
    if (!this.isVerifiedAuthority(this.caller).value) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.vaultsByOwner.has(this.caller)) return { ok: false, value: ERR_VAULT_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.creationFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextVaultId;
    const vault: Vault = {
      owner: this.caller,
      balance: 0,
      lockPeriod,
      conditionType,
      conditionParam,
      timestamp: this.blockHeight,
      creator: this.caller,
      vaultType,
      interestRate,
      gracePeriod,
      location,
      currency,
      status: true,
      minDeposit,
      maxWithdraw,
      beneficiary,
      releaseThreshold,
    };
    this.state.vaults.set(id, vault);
    this.state.vaultsByOwner.set(this.caller, id);
    this.state.nextVaultId++;
    return { ok: true, value: id };
  }

  getVault(id: number): Vault | null {
    return this.state.vaults.get(id) || null;
  }

  depositToVault(id: number, amount: number): Result<boolean> {
    const vault = this.state.vaults.get(id);
    if (!vault) return { ok: false, value: false };
    if (vault.owner !== this.caller) return { ok: false, value: false };
    if (amount <= 0) return { ok: false, value: false };
    if (amount < vault.minDeposit) return { ok: false, value: false };

    this.stxTransfers.push({ amount, from: this.caller, to: this.contractCaller });

    const updated: Vault = {
      ...vault,
      balance: vault.balance + amount,
    };
    this.state.vaults.set(id, updated);
    return { ok: true, value: true };
  }

  requestRelease(id: number, amount: number): Result<boolean> {
    const vault = this.state.vaults.get(id);
    if (!vault) return { ok: false, value: false };
    if (vault.owner !== this.caller) return { ok: false, value: false };
    if (amount <= 0) return { ok: false, value: false };
    if (amount > vault.balance) return { ok: false, value: false };
    if (amount > vault.maxWithdraw) return { ok: false, value: false };
    if (this.blockHeight < vault.timestamp + vault.lockPeriod) return { ok: false, value: false };
    if (vault.conditionType === "time" && this.blockHeight < vault.conditionParam) return { ok: false, value: false };

    this.stxTransfers.push({ amount, from: this.contractCaller, to: vault.owner });

    const updated: Vault = {
      ...vault,
      balance: vault.balance - amount,
    };
    this.state.vaults.set(id, updated);
    return { ok: true, value: true };
  }

  updateVault(id: number, updateLockPeriod: number, updateBalance: number): Result<boolean> {
    const vault = this.state.vaults.get(id);
    if (!vault) return { ok: false, value: false };
    if (vault.creator !== this.caller) return { ok: false, value: false };
    if (updateLockPeriod <= 0) return { ok: false, value: false };
    if (updateBalance < 0) return { ok: false, value: false };

    const updated: Vault = {
      ...vault,
      lockPeriod: updateLockPeriod,
      balance: updateBalance,
      timestamp: this.blockHeight,
    };
    this.state.vaults.set(id, updated);
    this.state.vaultUpdates.set(id, {
      updateBalance,
      updateLockPeriod,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getVaultCount(): Result<number> {
    return { ok: true, value: this.state.nextVaultId };
  }

  checkVaultExistence(owner: string): Result<boolean> {
    return { ok: true, value: this.state.vaultsByOwner.has(owner) };
  }
}

describe("VaultManager", () => {
  let contract: VaultManagerMock;

  beforeEach(() => {
    contract = new VaultManagerMock();
    contract.reset();
  });

  it("creates a vault successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const vault = contract.getVault(0);
    expect(vault?.owner).toBe("ST1TEST");
    expect(vault?.balance).toBe(0);
    expect(vault?.lockPeriod).toBe(30);
    expect(vault?.conditionType).toBe("time");
    expect(vault?.conditionParam).toBe(100);
    expect(vault?.vaultType).toBe("emergency");
    expect(vault?.interestRate).toBe(5);
    expect(vault?.gracePeriod).toBe(7);
    expect(vault?.location).toBe("LocationX");
    expect(vault?.currency).toBe("STX");
    expect(vault?.minDeposit).toBe(50);
    expect(vault?.maxWithdraw).toBe(1000);
    expect(vault?.beneficiary).toBe(null);
    expect(vault?.releaseThreshold).toBe(50);
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate vault for owner", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    const result = contract.createVault(
      60,
      "event",
      200,
      "savings",
      10,
      14,
      "LocationY",
      "SIP10",
      100,
      2000,
      "ST3BEN",
      60
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_VAULT_ALREADY_EXISTS);
  });

  it("rejects non-authorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2FAKE";
    contract.authorities = new Set();
    const result = contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects vault creation without authority contract", () => {
    const result = contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid lock period", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createVault(
      0,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_LOCK_PERIOD);
  });

  it("rejects invalid condition type", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createVault(
      30,
      "invalid",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CONDITION_TYPE);
  });

  it("deposits to vault successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    const result = contract.depositToVault(0, 200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const vault = contract.getVault(0);
    expect(vault?.balance).toBe(200);
    expect(contract.stxTransfers).toEqual([
      { amount: 500, from: "ST1TEST", to: "ST2TEST" },
      { amount: 200, from: "ST1TEST", to: "STCONTRACT" },
    ]);
  });

  it("rejects deposit to non-existent vault", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.depositToVault(99, 200);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects deposit by non-owner", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    contract.caller = "ST3FAKE";
    const result = contract.depositToVault(0, 200);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("requests release successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    contract.depositToVault(0, 200);
    contract.blockHeight = 150;
    const result = contract.requestRelease(0, 100);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const vault = contract.getVault(0);
    expect(vault?.balance).toBe(100);
    expect(contract.stxTransfers).toEqual([
      { amount: 500, from: "ST1TEST", to: "ST2TEST" },
      { amount: 200, from: "ST1TEST", to: "STCONTRACT" },
      { amount: 100, from: "STCONTRACT", to: "ST1TEST" },
    ]);
  });

  it("rejects release before lock period", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    contract.depositToVault(0, 200);
    contract.blockHeight = 20;
    const result = contract.requestRelease(0, 100);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects release if condition not met", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    contract.depositToVault(0, 200);
    contract.blockHeight = 50;
    const result = contract.requestRelease(0, 100);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("updates a vault successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    const result = contract.updateVault(0, 60, 300);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const vault = contract.getVault(0);
    expect(vault?.lockPeriod).toBe(60);
    expect(vault?.balance).toBe(300);
    const update = contract.state.vaultUpdates.get(0);
    expect(update?.updateLockPeriod).toBe(60);
    expect(update?.updateBalance).toBe(300);
    expect(update?.updater).toBe("ST1TEST");
  });

  it("rejects update for non-existent vault", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updateVault(99, 60, 300);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects update by non-creator", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateVault(0, 60, 300);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets creation fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setCreationFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.creationFee).toBe(1000);
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects creation fee change without authority contract", () => {
    const result = contract.setCreationFee(1000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("checks vault existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    const result = contract.checkVaultExistence("ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkVaultExistence("STNON");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses vault parameters with Clarity types", () => {
    const conditionType = stringUtf8CV("time");
    const lockPeriod = uintCV(30);
    const amount = uintCV(100);
    expect(conditionType.value).toBe("time");
    expect(lockPeriod.value).toEqual(BigInt(30));
    expect(amount.value).toEqual(BigInt(100));
  });

  it("rejects vault creation with invalid beneficiary", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      "ST1TEST",
      50
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_BENEFICIARY);
  });

  it("rejects vault creation with max vaults exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxVaults = 1;
    contract.createVault(
      30,
      "time",
      100,
      "emergency",
      5,
      7,
      "LocationX",
      "STX",
      50,
      1000,
      null,
      50
    );
    const result = contract.createVault(
      60,
      "event",
      200,
      "savings",
      10,
      14,
      "LocationY",
      "SIP10",
      100,
      2000,
      "ST3BEN",
      60
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_VAULTS_EXCEEDED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });
});