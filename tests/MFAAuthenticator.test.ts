import { describe, it, expect, beforeEach } from "vitest";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_VAULT_ID = 101;
const ERR_MFA_NOT_ENABLED = 105;
const ERR_MFA_ALREADY_ENABLED = 106;
const ERR_INVALID_MFA_TYPE = 107;
const ERR_MAX_FACTORS_EXCEEDED = 108;
const ERR_FACTOR_NOT_FOUND = 109;
const ERR_REPLAY_ATTACK = 110;
const ERR_INVALID_CHALLENGE = 111;
const ERR_CHALLENGE_EXPIRED = 112;
const ERR_INSUFFICIENT_FACTORS = 113;
const ERR_LOCKED_OUT = 114;
const ERR_INVALID_RECOVERY = 115;

const MFA_TYPE_EMAIL = 1;
const MFA_TYPE_SMS = 2;
const MFA_TYPE_BIOMETRIC = 3;
const MFA_TYPE_RECOVERY = 4;

interface VaultMFA {
  owner: string;
  enabled: boolean;
  threshold: number;
  failedAttempts: number;
  lockedUntil: number | null;
  lastChallenge: number | null;
  challengeNonce: Uint8Array | null;
  factors: number[];
}

interface MFAFactor {
  enabled: boolean;
  secretHash: Uint8Array;
  lastUsed: number;
  recoveryCode: Uint8Array | null;
}

interface Challenge {
  timestamp: number;
  factorsRequired: number;
  factorsVerified: number[];
}

class MFAAuthenticatorMock {
  state: {
    nextVaultId: number;
    vaultMFA: Map<number, VaultMFA>;
    mfaFactors: Map<string, MFAFactor>;
    usedNonces: Map<string, boolean>;
    challengeStore: Map<string, Challenge>;
  } = {
    nextVaultId: 1,
    vaultMFA: new Map(),
    mfaFactors: new Map(),
    usedNonces: new Map(),
    challengeStore: new Map(),
  };
  blockHeight: number = 1000;
  caller: string = "ST1OWNER";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextVaultId: 1,
      vaultMFA: new Map(),
      mfaFactors: new Map(),
      usedNonces: new Map(),
      challengeStore: new Map(),
    };
    this.blockHeight = 1000;
    this.caller = "ST1OWNER";
  }

  initializeVaultMfa(vaultId: number, owner: string): Result<boolean> {
    if (this.state.vaultMFA.has(vaultId)) return { ok: false, value: ERR_INVALID_VAULT_ID };
    this.state.vaultMFA.set(vaultId, {
      owner,
      enabled: false,
      threshold: 0,
      failedAttempts: 0,
      lockedUntil: null,
      lastChallenge: null,
      challengeNonce: null,
      factors: [],
    });
    return { ok: true, value: true };
  }

  enableMfa(vaultId: number, threshold: number): Result<boolean> {
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault) return { ok: false, value: ERR_INVALID_VAULT_ID };
    if (vault.owner !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (vault.enabled) return { ok: false, value: ERR_MFA_ALREADY_ENABLED };
    if (threshold === 0 || threshold > 4) return { ok: false, value: ERR_INSUFFICIENT_FACTORS };
    this.state.vaultMFA.set(vaultId, { ...vault, enabled: true, threshold });
    return { ok: true, value: true };
  }

  disableMfa(vaultId: number): Result<boolean> {
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault) return { ok: false, value: ERR_INVALID_VAULT_ID };
    if (vault.owner !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!vault.enabled) return { ok: false, value: ERR_MFA_NOT_ENABLED };
    this.state.vaultMFA.set(vaultId, {
      ...vault,
      enabled: false,
      threshold: 0,
      failedAttempts: 0,
      lockedUntil: null,
      lastChallenge: null,
      challengeNonce: null,
      factors: [],
    });
    return { ok: true, value: true };
  }

  addMfaFactor(
    vaultId: number,
    factorType: number,
    secretHash: Uint8Array,
    recoveryCode: Uint8Array | null
  ): Result<boolean> {
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault || !vault.enabled || vault.owner !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const key = `${vaultId}-${factorType}`;
    if (this.state.mfaFactors.has(key)) return { ok: false, value: ERR_MAX_FACTORS_EXCEEDED };
    if (![1, 2, 3, 4].includes(factorType)) return { ok: false, value: ERR_INVALID_MFA_TYPE };
    this.state.mfaFactors.set(key, {
      enabled: true,
      secretHash,
      lastUsed: 0,
      recoveryCode: recoveryCode || null,
    });
    return { ok: true, value: true };
  }

  removeMfaFactor(vaultId: number, factorType: number): Result<boolean> {
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault || !vault.enabled || vault.owner !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const key = `${vaultId}-${factorType}`;
    if (!this.state.mfaFactors.has(key)) return { ok: false, value: ERR_FACTOR_NOT_FOUND };
    this.state.mfaFactors.delete(key);
    return { ok: true, value: true };
  }

  initiateChallenge(vaultId: number, action: number): Result<Uint8Array> {
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault || !vault.enabled) return { ok: false, value: ERR_MFA_NOT_ENABLED };
    if (vault.lockedUntil && this.blockHeight < vault.lockedUntil) return { ok: false, value: ERR_LOCKED_OUT };
    const nonce = crypto.getRandomValues(new Uint8Array(32));
    const nonceKey = `${vaultId}-${Array.from(nonce).join(",")}`;
    this.state.vaultMFA.set(vaultId, { ...vault, lastChallenge: this.blockHeight, challengeNonce: nonce });
    this.state.challengeStore.set(nonceKey, {
      timestamp: this.blockHeight,
      factorsRequired: vault.threshold,
      factorsVerified: [],
    });
    return { ok: true, value: nonce };
  }

  verifyFactor(
    vaultId: number,
    factorType: number,
    signature: Uint8Array,
    pubkey: Uint8Array,
    nonce: Uint8Array,
    action: number
  ): Result<boolean> {
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault || !vault.enabled) return { ok: false, value: ERR_MFA_NOT_ENABLED };
    const factorKey = `${vaultId}-${factorType}`;
    const factor = this.state.mfaFactors.get(factorKey);
    if (!factor || !factor.enabled) return { ok: false, value: ERR_FACTOR_NOT_FOUND };
    const nonceKey = `${vaultId}-${Array.from(nonce).join(",")}`;
    if (this.state.usedNonces.has(nonceKey)) return { ok: false, value: ERR_REPLAY_ATTACK };
    const challenge = this.state.challengeStore.get(nonceKey);
    if (!challenge || this.blockHeight - challenge.timestamp > 30) return { ok: false, value: ERR_CHALLENGE_EXPIRED };

    this.state.usedNonces.set(nonceKey, true);
    const updated = [...challenge.factorsVerified, factorType].slice(0, 4);
    this.state.challengeStore.set(nonceKey, { ...challenge, factorsVerified: updated });
    this.state.mfaFactors.set(factorKey, { ...factor, lastUsed: this.blockHeight });

    const isComplete = updated.length >= vault.threshold;
    return { ok: true, value: isComplete };
  }

  completeChallenge(vaultId: number, nonce: Uint8Array): Result<boolean> {
    const nonceKey = `${vaultId}-${Array.from(nonce).join(",")}`;
    const challenge = this.state.challengeStore.get(nonceKey);
    if (!challenge) return { ok: false, value: ERR_INVALID_CHALLENGE };
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault) return { ok: false, value: ERR_INVALID_VAULT_ID };
    if (challenge.factorsVerified.length < challenge.factorsRequired) return { ok: false, value: ERR_INSUFFICIENT_FACTORS };
    this.state.challengeStore.delete(nonceKey);
    this.state.vaultMFA.set(vaultId, { ...vault, failedAttempts: 0, lockedUntil: null });
    return { ok: true, value: true };
  }

  emergencyRecovery(vaultId: number, recoveryCode: Uint8Array, newOwner: string): Result<boolean> {
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault || !vault.enabled) return { ok: false, value: ERR_MFA_NOT_ENABLED };
    const factor = this.state.mfaFactors.get(`${vaultId}-${MFA_TYPE_RECOVERY}`);
    if (!factor || !factor.recoveryCode || !arraysEqual(factor.recoveryCode, recoveryCode)) {
      return { ok: false, value: ERR_INVALID_RECOVERY };
    }
    this.state.vaultMFA.set(vaultId, { ...vault, owner: newOwner, failedAttempts: 0, lockedUntil: null });
    this.state.mfaFactors.delete(`${vaultId}-${MFA_TYPE_RECOVERY}`);
    return { ok: true, value: true };
  }

  incrementFailedAttempts(vaultId: number): void {
    const vault = this.state.vaultMFA.get(vaultId);
    if (!vault) return;
    const newCount = vault.failedAttempts + 1;
    if (newCount >= 5) {
      this.state.vaultMFA.set(vaultId, {
        ...vault,
        failedAttempts: 0,
        lockedUntil: this.blockHeight + 100,
      });
    } else {
      this.state.vaultMFA.set(vaultId, { ...vault, failedAttempts: newCount });
    }
  }
}

function arraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, i) => val === b[i]);
}

interface Result<T> {
  ok: boolean;
  value: T;
}

describe("MFAAuthenticator", () => {
  let auth: MFAAuthenticatorMock;

  beforeEach(() => {
    auth = new MFAAuthenticatorMock();
    auth.reset();
  });

  it("initializes vault MFA correctly", () => {
    const result = auth.initializeVaultMfa(1, "ST1OWNER");
    expect(result.ok).toBe(true);
    const vault = auth.state.vaultMFA.get(1);
    expect(vault?.owner).toBe("ST1OWNER");
    expect(vault?.enabled).toBe(false);
  });

  it("enables MFA with valid threshold", () => {
    auth.initializeVaultMfa(1, "ST1OWNER");
    const result = auth.enableMfa(1, 2);
    expect(result.ok).toBe(true);
    const vault = auth.state.vaultMFA.get(1);
    expect(vault?.enabled).toBe(true);
    expect(vault?.threshold).toBe(2);
  });

  it("rejects enabling MFA twice", () => {
    auth.initializeVaultMfa(1, "ST1OWNER");
    auth.enableMfa(1, 2);
    const result = auth.enableMfa(1, 2);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MFA_ALREADY_ENABLED);
  });

  it("adds and removes MFA factors", () => {
    auth.initializeVaultMfa(1, "ST1OWNER");
    auth.enableMfa(1, 2);
    const hash = new Uint8Array(32).fill(1);
    const result1 = auth.addMfaFactor(1, MFA_TYPE_EMAIL, hash, null);
    expect(result1.ok).toBe(true);
    const result2 = auth.addMfaFactor(1, MFA_TYPE_SMS, hash, null);
    expect(result2.ok).toBe(true);
    const result3 = auth.removeMfaFactor(1, MFA_TYPE_EMAIL);
    expect(result3.ok).toBe(true);
    expect(auth.state.mfaFactors.has("1-1")).toBe(false);
  });

  it("prevents replay attacks", () => {
    auth.initializeVaultMfa(1, "ST1OWNER");
    auth.enableMfa(1, 1);
    auth.addMfaFactor(1, MFA_TYPE_EMAIL, new Uint8Array(32).fill(1), null);

    const init = auth.initiateChallenge(1, 1);
    const nonce = init.value;
    const sig = new Uint8Array(65).fill(3);
    const pub = new Uint8Array(33).fill(4);

    auth.verifyFactor(1, MFA_TYPE_EMAIL, sig, pub, nonce, 1);
    const replay = auth.verifyFactor(1, MFA_TYPE_EMAIL, sig, pub, nonce, 1);
    expect(replay.ok).toBe(false);
    expect(replay.value).toBe(ERR_REPLAY_ATTACK);
  });

  it("handles emergency recovery", () => {
    auth.initializeVaultMfa(1, "ST1OWNER");
    auth.enableMfa(1, 1);
    const code = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    auth.addMfaFactor(1, MFA_TYPE_RECOVERY, new Uint8Array(32).fill(9), code);

    const result = auth.emergencyRecovery(1, code, "ST2NEW");
    expect(result.ok).toBe(true);
    const vault = auth.state.vaultMFA.get(1);
    expect(vault?.owner).toBe("ST2NEW");
  });
});