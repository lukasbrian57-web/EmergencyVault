import { describe, it, expect, beforeEach, vi } from "vitest";
import { Cl } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_VAULT_ID = 101;
const ERR_INVALID_CONDITION_TYPE = 102;
const ERR_CONDITION_NOT_MET = 103;
const ERR_INVALID_BLOCK_HEIGHT = 104;
const ERR_ORACLE_NOT_SET = 113;
const ERR_INVALID_ORACLE_KEY = 105;
const ERR_INVALID_GUARDIAN_COUNT = 106;
const ERR_INVALID_THRESHOLD = 107;
const ERR_INVALID_EMERGENCY_TYPE = 108;
const ERR_INVALID_NONCE = 117;
const ERR_INVALID_SIGNATURE = 116;
const ERR_EXPIRED_PROOF = 118;

interface VaultCondition {
  "condition-type": bigint;
  "param-a": bigint;
  "param-b": bigint;
  "param-c": bigint;
  active: boolean;
  "created-at": bigint;
  "last-triggered": bigint;
  "cooldown-end": bigint;
  "expiry-block": bigint;
}

interface GuardianApproval {
  approved: boolean;
  timestamp: bigint;
}

interface OracleTrigger {
  active: boolean;
  "last-updated": bigint;
  source: string;
}

interface MockState {
  oracleContract: string | null;
  nextVaultId: bigint;
  globalCooldown: bigint;
  maxGuardians: bigint;
  minApprovalThreshold: bigint;
  vaultConditions: Map<bigint, VaultCondition>;
  guardianApprovals: Map<string, GuardianApproval>;
  oracleTriggers: Map<string, OracleTrigger>;
  mfaNonces: Map<string, bigint>;
  combinedConditions: Map<bigint, bigint[]>;
  blockHeight: bigint;
  caller: string;
}

class ReleaseConditionsMock {
  state: MockState = {
    oracleContract: null,
    nextVaultId: 0n,
    globalCooldown: 144n,
    maxGuardians: 7n,
    minApprovalThreshold: 2n,
    vaultConditions: new Map(),
    guardianApprovals: new Map(),
    oracleTriggers: new Map(),
    mfaNonces: new Map(),
    combinedConditions: new Map(),
    blockHeight: 1000n,
    caller: "ST1TEST",
  };

  reset() {
    this.state = {
      oracleContract: null,
      nextVaultId: 0n,
      globalCooldown: 144n,
      maxGuardians: 7n,
      minApprovalThreshold: 2n,
      vaultConditions: new Map(),
      guardianApprovals: new Map(),
      oracleTriggers: new Map(),
      mfaNonces: new Map(),
      combinedConditions: new Map(),
      blockHeight: 1000n,
      caller: "ST1TEST",
    };
  }

  setOracleContract(contract: string): { ok: boolean; value: boolean } {
    if (this.state.caller !== "ST1TEST") return { ok: false, value: false };
    if (this.state.oracleContract !== null) return { ok: false, value: false };
    this.state.oracleContract = contract;
    return { ok: true, value: true };
  }

  registerVaultCondition(
    vaultId: bigint,
    conditionType: bigint,
    paramA: bigint,
    paramB: bigint,
    paramC: bigint,
    cooldown: bigint,
    expiryBlock: bigint
  ): { ok: boolean; value: bigint | number } {
    if (vaultId !== this.state.nextVaultId) return { ok: false, value: ERR_INVALID_VAULT_ID };
    if (![1n, 2n, 3n, 4n, 5n].includes(conditionType)) return { ok: false, value: ERR_INVALID_CONDITION_TYPE };
    if (cooldown > 10080n) return { ok: false, value: 109 };
    if (expiryBlock <= this.state.blockHeight) return { ok: false, value: 110 };

    this.state.vaultConditions.set(vaultId, {
      "condition-type": conditionType,
      "param-a": paramA,
      "param-b": paramB,
      "param-c": paramC,
      active: true,
      "created-at": this.state.blockHeight,
      "last-triggered": 0n,
      "cooldown-end": 0n,
      "expiry-block": expiryBlock,
    });
    this.state.nextVaultId += 1n;
    return { ok: true, value: vaultId };
  }

  evaluateTimelock(vaultId: bigint, currentBlock: bigint): { ok: boolean; value: boolean | number } {
    const cond = this.state.vaultConditions.get(vaultId);
    if (!cond) return { ok: false, value: ERR_INVALID_VAULT_ID };
    if (cond["condition-type"] !== 1n) return { ok: false, value: ERR_INVALID_CONDITION_TYPE };
    if (currentBlock < cond["param-a"]) return { ok: false, value: ERR_CONDITION_NOT_MET };
    if (cond["cooldown-end"] > this.state.blockHeight) return { ok: false, value: ERR_CONDITION_NOT_MET };
    if (this.state.blockHeight >= cond["expiry-block"]) return { ok: false, value: 103 };

    this.state.vaultConditions.set(vaultId, {
      ...cond,
      "last-triggered": currentBlock,
      "cooldown-end": currentBlock + cond["param-b"],
    });
    return { ok: true, value: true };
  }

  evaluateGuardianApproval(
    vaultId: bigint,
    guardian: string,
    approval: boolean
  ): { ok: boolean; value: bigint | number } {
    const cond = this.state.vaultConditions.get(vaultId);
    if (!cond) return { ok: false, value: ERR_INVALID_VAULT_ID };
    if (cond["condition-type"] !== 2n) return { ok: false, value: ERR_INVALID_CONDITION_TYPE };

    const key = `${vaultId}-${guardian}`;
    this.state.guardianApprovals.set(key, { approved: approval, timestamp: this.state.blockHeight });

    const threshold = cond["param-b"];
    let approvals = 0n;
    for (const g of ["G1", "G2", "G3"]) {
      const k = `${vaultId}-${g}`;
      const a = this.state.guardianApprovals.get(k);
      if (a?.approved) approvals += 1n;
    }

    if (approvals >= threshold) {
      this.state.vaultConditions.set(vaultId, {
        ...cond,
        "last-triggered": this.state.blockHeight,
        "cooldown-end": this.state.blockHeight + cond["param-c"],
      });
    }
    return { ok: true, value: approvals };
  }

  evaluateOracleTrigger(vaultId: bigint, eventKey: string): { ok: boolean; value: boolean | number } {
    if (!this.state.oracleContract) return { ok: false, value: ERR_ORACLE_NOT_SET };
    if (!["emergency-event", "natural-disaster", "user-incapacity"].includes(eventKey))
      return { ok: false, value: ERR_INVALID_EMERGENCY_TYPE };

    const trigger = this.state.oracleTriggers.get(eventKey);
    if (!trigger?.active) return { ok: false, value: ERR_INVALID_ORACLE_KEY };

    const cond = this.state.vaultConditions.get(vaultId);
    if (!cond) return { ok: false, value: ERR_INVALID_VAULT_ID };
    if (trigger["last-updated"] <= cond["last-triggered"]) return { ok: false, value: ERR_CONDITION_NOT_MET };
    if (cond["cooldown-end"] > this.state.blockHeight) return { ok: false, value: ERR_CONDITION_NOT_MET };
    if (this.state.blockHeight >= cond["expiry-block"]) return { ok: false, value: 103 };

    this.state.vaultConditions.set(vaultId, {
      ...cond,
      "last-triggered": trigger["last-updated"],
      "cooldown-end": trigger["last-updated"] + this.state.globalCooldown,
    });
    return { ok: true, value: true };
  }

  evaluateMfaChallenge(
    vaultId: bigint,
    user: string,
    nonce: bigint,
    _signature: Uint8Array
  ): { ok: boolean; value: boolean | number } {
    const cond = this.state.vaultConditions.get(vaultId);
    if (!cond) return { ok: false, value: ERR_INVALID_VAULT_ID };
    if (cond["condition-type"] !== 4n) return { ok: false, value: ERR_INVALID_CONDITION_TYPE };

    const key = `${vaultId}-${user}`;
    const stored = this.state.mfaNonces.get(key) || 0n;
    if (nonce !== stored + 1n) return { ok: false, value: ERR_INVALID_NONCE };
    if (this.state.blockHeight <= stored) return { ok: false, value: ERR_EXPIRED_PROOF };

    this.state.mfaNonces.set(key, nonce);
    this.state.vaultConditions.set(vaultId, {
      ...cond,
      "last-triggered": this.state.blockHeight,
      "cooldown-end": this.state.blockHeight + cond["param-a"],
    });
    return { ok: true, value: true };
  }

  getVaultCondition(vaultId: bigint): VaultCondition | null {
    return this.state.vaultConditions.get(vaultId) || null;
  }

  advanceBlock(height: bigint) {
    this.state.blockHeight = height;
  }

  setOracleTrigger(key: string, active: boolean, updated: bigint, source: string) {
    this.state.oracleTriggers.set(key, { active, "last-updated": updated, source });
  }
}

describe("ReleaseConditions", () => {
  let contract: ReleaseConditionsMock;

  beforeEach(() => {
    contract = new ReleaseConditionsMock();
    contract.reset();
  });

  it("registers and evaluates timelock condition", () => {
    contract.registerVaultCondition(0n, 1n, 1100n, 50n, 0n, 20n, 2000n);
    contract.advanceBlock(1150n);
    const result = contract.evaluateTimelock(0n, 1150n);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const cond = contract.getVaultCondition(0n);
    expect(cond?.["last-triggered"]).toBe(1150n);
    expect(cond?.["cooldown-end"]).toBe(1200n);
  });

  it("rejects timelock before unlock time", () => {
    contract.registerVaultCondition(0n, 1n, 1200n, 50n, 0n, 20n, 2000n);
    contract.advanceBlock(1150n);
    const result = contract.evaluateTimelock(0n, 1150n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CONDITION_NOT_MET);
  });

  it("enforces cooldown after trigger", () => {
    contract.registerVaultCondition(0n, 1n, 1100n, 100n, 0n, 20n, 2000n);
    contract.advanceBlock(1150n);
    contract.evaluateTimelock(0n, 1150n);
    contract.advanceBlock(1180n);
    const result = contract.evaluateTimelock(0n, 1180n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CONDITION_NOT_MET);
  });

  it("allows guardian approval with threshold", () => {
    contract.registerVaultCondition(0n, 2n, 3n, 2n, 50n, 20n, 2000n);
    contract.evaluateGuardianApproval(0n, "G1", true);
    const result1 = contract.evaluateGuardianApproval(0n, "G2", true);
    expect(result1.ok).toBe(true);
    expect(result1.value).toBe(2n);

    const cond = contract.getVaultCondition(0n);
    expect(cond?.["last-triggered"] > 0n).toBe(true);
  });

  it("triggers on oracle event", () => {
    contract.setOracleContract("ORACLE");
    contract.setOracleTrigger("emergency-event", true, 1200n, "ORACLE");
    contract.registerVaultCondition(0n, 3n, 0n, 0n, 0n, 20n, 2000n);
    contract.advanceBlock(1250n);
    const result = contract.evaluateOracleTrigger(0n, "emergency-event");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });

  it("rejects oracle without contract", () => {
    contract.registerVaultCondition(0n, 3n, 0n, 0n, 0n, 20n, 2000n);
    const result = contract.evaluateOracleTrigger(0n, "emergency-event");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ORACLE_NOT_SET);
  });

  it("validates MFA nonce sequence", () => {
    contract.registerVaultCondition(0n, 4n, 100n, 0n, 0n, 20n, 2000n);
    const result1 = contract.evaluateMfaChallenge(0n, "USER", 1n, new Uint8Array(65));
    expect(result1.ok).toBe(true);

    const result2 = contract.evaluateMfaChallenge(0n, "USER", 3n, new Uint8Array(65));
    expect(result2.ok).toBe(false);
    expect(result2.value).toBe(ERR_INVALID_NONCE);
  });

  it("prevents expired MFA proof", () => {
    contract.registerVaultCondition(0n, 4n, 100n, 0n, 0n, 20n, 2000n);
    contract.advanceBlock(1500n);
    contract.state.mfaNonces.set("0-USER", 1600n);
    const result = contract.evaluateMfaChallenge(0n, "USER", 1601n, new Uint8Array(65));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_EXPIRED_PROOF);
  });

  it("respects condition expiry", () => {
    contract.registerVaultCondition(0n, 1n, 1100n, 50n, 0n, 20n, 1200n);
    contract.advanceBlock(1250n);
    const result = contract.evaluateTimelock(0n, 1300n);
    expect(result.ok).toBe(false);
  });
});