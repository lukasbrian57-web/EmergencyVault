# EmergencyVault

## Overview

EmergencyVault is a Web3 project built on the Stacks blockchain using Clarity smart contracts. It allows users to lock cryptocurrency funds (primarily STX, but extensible to SIP-10 tokens) in secure, blockchain-based vaults for emergency use only. Funds can be locked with predefined release conditions, such as time-based locks, multi-factor authentication (MFA) triggers, or trusted guardian approvals. Access is facilitated through a user-friendly Web2 app that integrates with blockchain wallets and handles MFA via email/SMS/biometrics, ensuring secure and verifiable emergency releases without daily access temptations.

This project solves real-world problems like:
- **Financial Discipline and Security**: Helps users save for emergencies without the risk of impulsive spending, addressing issues like overspending or financial instability.
- **Disaster Preparedness**: Provides quick access to funds during crises (e.g., natural disasters, medical emergencies) while preventing unauthorized access.
- **Inheritance and Legacy Planning**: Allows users to set up vaults that release funds to beneficiaries upon verified events (e.g., death or incapacity), reducing probate delays and disputes.
- **Global Accessibility**: Empowers underbanked populations in regions with unstable banking systems to securely store and access emergency funds via mobile apps.
- **Fraud Prevention**: Uses blockchain immutability and MFA to mitigate risks from hacks, theft, or coercion, common in traditional savings accounts.

The system involves 6 core smart contracts written in Clarity, ensuring decentralized, transparent, and secure operations. The Web2 app (not included in this repo but described below) serves as the frontend, handling user interactions, MFA, and blockchain transactions via the Stacks.js library.

## Architecture

### High-Level Flow
1. **User Onboarding**: Via Web2 app, users connect their Stacks wallet, set up MFA (e.g., email + biometric), and create a vault.
2. **Locking Funds**: Users deposit STX/tokens into a personal vault with release conditions (e.g., time lock, guardian approval).
3. **Emergency Access**: In emergencies, users initiate release via the app, which verifies MFA and triggers on-chain validation.
4. **Release Execution**: If conditions are met, funds are transferred to the user's wallet or designated beneficiary.
5. **Auditing and Governance**: All actions are logged on-chain for transparency, with admin controls for upgrades.

### Smart Contracts
The project consists of 6 Clarity smart contracts:

1. **VaultManager.clar**: Core contract for creating, managing, and querying user vaults. Handles fund deposits, locking mechanisms, and basic metadata (e.g., owner, lock amount, release conditions).
   
2. **ReleaseConditions.clar**: Defines and evaluates release rules, such as time-based unlocks (e.g., after a certain block height) or event-based triggers (integrated with oracles for real-world events like disasters).

3. **MFAAuthenticator.clar**: Integrates with off-chain MFA via signed messages or oracle feeds. Verifies multi-signature approvals or challenge-response mechanisms to authorize releases.

4. **GuardianRegistry.clar**: Manages trusted guardians (e.g., family members) who can approve releases in cases like user incapacity. Supports multi-guardian consensus (e.g., 2-of-3 approvals).

5. **TokenHandler.clar**: Handles deposits/withdrawals of STX and SIP-10 fungible tokens, ensuring secure transfers and balance tracking within vaults.

6. **AuditLogger.clar**: Logs all critical events (deposits, releases, approvals) immutably on-chain for auditing, compliance, and dispute resolution.

These contracts interact via traits and public functions, ensuring modularity and upgradability.

## Installation and Setup

### Prerequisites
- Stacks Blockchain: Deploy on Stacks testnet or mainnet.
- Clarity Development Tools: Install Clarinet (Stacks CLI) via `cargo install clarinet`.
- Node.js: For testing and integration with Web2 app (optional).

### Deployment
1. Clone the repo: `this repo`
2. Navigate to the project: `cd EmergencyVault`
3. Initialize Clarinet project: `clarinet integrate` (if not already set up).
4. Deploy contracts: Use `clarinet deploy` for local devnet or configure for testnet/mainnet via Hiro's tools.
5. Test: Run `clarinet test` to execute unit tests for all contracts.

## Usage

### Web2 App Integration (Conceptual)
The Web2 app (built with React/Vue + Stacks.js) would:
- Authenticate users via wallet connect.
- Handle MFA setup (using services like Auth0 or Twilio for SMS/email).
- Call contract functions (e.g., `deposit-funds` in VaultManager) via transactions.
- For releases: Generate MFA challenges, sign messages, and submit to MFAAuthenticator.

Example User Flow in App:
1. Create Vault: Call `create-vault` with params like lock-amount and release-type.
2. Deposit: Transfer STX to the vault address.
3. Emergency Release: Verify MFA, then call `request-release` which checks conditions and logs via AuditLogger.

### Example Clarity Code Snippets

#### VaultManager.clar (Simplified)
```clarity
(define-trait vault-trait
  {
    (create-vault (principal uint (list 10 (tuple (condition-type uint) (param uint)))) (response bool uint))
    (deposit (principal uint) (response bool uint))
    (get-vault-info (principal) (response (tuple (balance uint) (locked-until uint)) uint))
  }
)

(define-public (create-vault (owner principal) (amount uint) (conditions (list 10 (tuple (type uint) (value uint)))))
  (begin
    (asserts! (> amount u0) (err u100)) ;; Amount must be positive
    (ok true)
  )
)
```

#### ReleaseConditions.clar (Simplified)
```clarity
(define-public (evaluate-condition (vault-id uint) (condition-type uint) (current-block uint))
  (if (== condition-type u1) ;; Time-based
    (if (>= current-block (get-locked-until vault-id))
      (ok true)
      (err u200)
    )
    (err u201)
  )
)
```

Full contract files are in the `/contracts` directory.

## Testing
- Unit tests in `/tests` cover edge cases like invalid deposits, failed MFA, and successful releases.
- Integration tests simulate full flows using Clarinet's devnet.

## Security Considerations
- **Audits**: Contracts should be audited by professionals before mainnet deployment.
- **MFA Off-Chain Risks**: Rely on trusted providers; on-chain verification mitigates tampering.
- **Reentrancy**: Clarity's design prevents common Ethereum vulnerabilities.
- **Upgrades**: Use proxy patterns if needed for future iterations.

## Roadmap
- V1: Core vault and release functionality.
- V2: Oracle integration for real-world events (e.g., weather APIs for disasters).
- V3: Mobile app with push notifications for guardian approvals.
- Community Governance: Add DAO for feature votes.

## License
MIT License. See `LICENSE` for details.