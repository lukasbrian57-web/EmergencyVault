(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-VAULT-ID u101)
(define-constant ERR-INVALID-NONCE u102)
(define-constant ERR-EXPIRED-SIGNATURE u103)
(define-constant ERR-INVALID-SIGNATURE u104)
(define-constant ERR-MFA-NOT-ENABLED u105)
(define-constant ERR-MFA-ALREADY-ENABLED u106)
(define-constant ERR-INVALID-MFA-TYPE u107)
(define-constant ERR-MAX-FACTORS-EXCEEDED u108)
(define-constant ERR-FACTOR-NOT-FOUND u109)
(define-constant ERR-REPLAY-ATTACK u110)
(define-constant ERR-INVALID-CHALLENGE u111)
(define-constant ERR-CHALLENGE-EXPIRED u112)
(define-constant ERR-INSUFFICIENT-FACTORS u113)
(define-constant ERR-LOCKED-OUT u114)
(define-constant ERR-INVALID-RECOVERY u115)

(define-constant MFA-TYPE-EMAIL u1)
(define-constant MFA-TYPE-SMS u2)
(define-constant MFA-TYPE-BIOMETRIC u3)
(define-constant MFA-TYPE-RECOVERY u4)

(define-constant MAX-FACTORS u4)
(define-constant SIGNATURE-VALIDITY-BLOCKS u144)
(define-constant CHALLENGE-TIMEOUT-BLOCKS u30)
(define-constant MAX-FAILED-ATTEMPTS u5)

(define-data-var next-vault-id uint u1)

(define-map vault-mfa
  uint
  {
    owner: principal,
    enabled: bool,
    threshold: uint,
    failed-attempts: uint,
    locked-until: (optional uint),
    last-challenge: (optional uint),
    challenge-nonce: (optional (buff 32)),
    factors: (list 4 uint)
  }
)

(define-map mfa-factors
  { vault-id: uint, factor-type: uint }
  {
    enabled: bool,
    secret-hash: (buff 32),
    last-used: uint,
    recovery-code: (optional (buff 8))
  }
)

(define-map used-nonces
  { vault-id: uint, nonce: (buff 32) }
  bool
)

(define-map challenge-store
  { vault-id: uint, nonce: (buff 32) }
  {
    timestamp: uint,
    factors-required: uint,
    factors-verified: (list 4 uint)
  }
)

(define-read-only (get-vault-mfa (vault-id uint))
  (map-get? vault-mfa vault-id)
)

(define-read-only (get-mfa-factor (vault-id uint) (factor-type uint))
  (map-get? mfa-factors { vault-id: vault-id, factor-type: factor-type })
)

(define-read-only (is-nonce-used (vault-id uint) (nonce (buff 32)))
  (default-to false (map-get? used-nonces { vault-id: vault-id, nonce: nonce }))
)

(define-read-only (validate-signature-age (signed-at uint))
  (let ((current block-height))
    (<= (- current signed-at) SIGNATURE-VALIDITY-BLOCKS)
  )
)

(define-private (hash-message (vault-id uint) (nonce (buff 32)) (action uint))
  (hash160 (concat (concat (to-consensus-buff? vault-id) nonce) (to-consensus-buff? action)))
)

(define-private (verify-factor-signature
  (vault-id uint)
  (factor-type uint)
  (signature (buff 65))
  (message-hash (buff 32))
  (pubkey (buff 33))
)
  (is-eq (secp256k1-verify message-hash signature pubkey) true)
)

(define-private (mark-nonce-used (vault-id uint) (nonce (buff 32)))
  (map-set used-nonces { vault-id: vault-id, nonce: nonce } true)
)

(define-private (increment-failed-attempts (vault-id uint))
  (match (map-get? vault-mfa vault-id)
    vault
      (let ((new-count (+ (get failed-attempts vault) u1)))
        (if (>= new-count MAX-FAILED-ATTEMPTS)
          (map-set vault-mfa vault-id
            (merge vault {
              failed-attempts: u0,
              locked-until: (some (+ block-height u100))
            })
          )
          (map-set vault-mfa vault-id
            (merge vault { failed-attempts: new-count })
          )
        )
        (ok new-count)
      )
    (err ERR-INVALID-VAULT-ID)
  )
)

(define-private (reset-failed-attempts (vault-id uint))
  (match (map-get? vault-mfa vault-id)
    vault
      (ok (map-set vault-mfa vault-id
        (merge vault {
          failed-attempts: u0,
          locked-until: none
        })
      ))
    (err ERR-INVALID-VAULT-ID)
  )
)

(define-public (enable-mfa (vault-id uint) (threshold uint))
  (let ((vault (unwrap! (map-get? vault-mfa vault-id) (err ERR-INVALID-VAULT-ID))))
    (asserts! (is-eq (get owner vault) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (get enabled vault)) (err ERR-MFA-ALREADY-ENABLED))
    (asserts! (and (> threshold u0) (<= threshold MAX-FACTORS)) (err ERR-INSUFFICIENT-FACTORS))
    (ok (map-set vault-mfa vault-id
      (merge vault {
        enabled: true,
        threshold: threshold,
        factors: (list )
      })
    ))
  )
)

(define-public (disable-mfa (vault-id uint))
  (let ((vault (unwrap! (map-get? vault-mfa vault-id) (err ERR-INVALID-VAULT-ID))))
    (asserts! (is-eq (get owner vault) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (get enabled vault) (err ERR-MFA-NOT-ENABLED))
    (ok (map-set vault-mfa vault-id
      (merge vault {
        enabled: false,
        threshold: u0,
        failed-attempts: u0,
        locked-until: none,
        last-challenge: none,
        challenge-nonce: none,
        factors: (list )
      })
    ))
  )
)

(define-public (add-mfa-factor
  (vault-id uint)
  (factor-type uint)
  (secret-hash (buff 32))
  (recovery-code (optional (buff 8)))
)
  (let ((vault (unwrap! (map-get? vault-mfa vault-id) (err ERR-INVALID-VAULT-ID))))
    (asserts! (is-eq (get owner vault) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (get enabled vault) (err ERR-MFA-NOT-ENABLED))
    (asserts!
      (or
        (is-eq factor-type MFA-TYPE-EMAIL)
        (is-eq factor-type MFA-TYPE-SMS)
        (is-eq factor-type MFA-TYPE-BIOMETRIC)
        (is-eq factor-type MFA-TYPE-RECOVERY)
      )
      (err ERR-INVALID-MFA-TYPE)
    )
    (asserts! (is-none (map-get? mfa-factors { vault-id: vault-id, factor-type: factor-type }))
      (err ERR-MAX-FACTORS-EXCEEDED))
    (ok (map-set mfa-factors
      { vault-id: vault-id, factor-type: factor-type }
      {
        enabled: true,
        secret-hash: secret-hash,
        last-used: u0,
        recovery-code: recovery-code
      }
    ))
  )
)

(define-public (remove-mfa-factor (vault-id uint) (factor-type uint))
  (let ((vault (unwrap! (map-get? vault-mfa vault-id) (err ERR-INVALID-VAULT-ID))))
    (asserts! (is-eq (get owner vault) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (get enabled vault) (err ERR-MFA-NOT-ENABLED))
    (asserts! (is-some (map-get? mfa-factors { vault-id: vault-id, factor-type: factor-type }))
      (err ERR-FACTOR-NOT-FOUND))
    (ok (map-delete mfa-factors { vault-id: vault-id, factor-type: factor-type }))
  )
)

(define-public (initiate-challenge (vault-id uint) (action uint))
  (let (
    (vault (unwrap! (map-get? vault-mfa vault-id) (err ERR-INVALID-VAULT-ID)))
    (nonce (unwrap! (get challenge-nonce vault) (err ERR-INVALID-CHALLENGE)))
  )
    (asserts! (get enabled vault) (err ERR-MFA-NOT-ENABLED))
    (asserts! (is-none (get locked-until vault)) (err ERR-LOCKED-OUT))
    (let ((new-nonce (hash160 (concat (to-consensus-buff? block-height) (to-consensus-buff? tx-sender)))))
      (map-set vault-mfa vault-id
        (merge vault {
          last-challenge: (some block-height),
          challenge-nonce: (some new-nonce)
        })
      )
      (map-set challenge-store
        { vault-id: vault-id, nonce: new-nonce }
        {
          timestamp: block-height,
          factors-required: (get threshold vault),
          factors-verified: (list )
        }
      )
      (ok new-nonce)
    )
  )
)

(define-public (verify-factor
  (vault-id uint)
  (factor-type uint)
  (signature (buff 65))
  (pubkey (buff 33))
  (nonce (buff 32))
  (action uint)
)
  (let (
    (vault (unwrap! (map-get? vault-mfa vault-id) (err ERR-INVALID-VAULT-ID)))
    (factor (unwrap! (map-get? mfa-factors { vault-id: vault-id, factor-type: factor-type }) (err ERR-FACTOR-NOT-FOUND)))
    (challenge (unwrap! (map-get? challenge-store { vault-id: vault-id, nonce: nonce }) (err ERR-INVALID-CHALLENGE)))
  )
    (asserts! (get enabled vault) (err ERR-MFA-NOT-ENABLED))
    (asserts! (get enabled factor) (err ERR-FACTOR-NOT-FOUND))
    (asserts! (is-nonce-used vault-id nonce) (err ERR-REPLAY-ATTACK))
    (asserts! (<= (- block-height (get timestamp challenge)) CHALLENGE-TIMEOUT-BLOCKS) (err ERR-CHALLENGE-EXPIRED))
    (let ((message-hash (hash-message vault-id nonce action)))
      (asserts! (verify-factor-signature vault-id factor-type signature message-hash pubkey) (err ERR-INVALID-SIGNATURE))
      (mark-nonce-used vault-id nonce)
      (let ((updated-factors (unwrap! (as-max-len? (append (get factors-verified challenge) factor-type) u4) (err ERR-MAX-FACTORS-EXCEEDED))))
        (map-set challenge-store
          { vault-id: vault-id, nonce: nonce }
          (merge challenge { factors-verified: updated-factors })
        )
        (map-set mfa-factors
          { vault-id: vault-id, factor-type: factor-type }
          (merge factor { last-used: block-height })
        )
        (ok (>= (len updated-factors) (get factors-required challenge)))
      )
    )
  )
)

(define-public (complete-challenge (vault-id uint) (nonce (buff 32)))
  (let (
    (vault (unwrap! (map-get? vault-mfa vault-id) (err ERR-INVALID-VAULT-ID)))
    (challenge (unwrap! (map-get? challenge-store { vault-id: vault-id, nonce: nonce }) (err ERR-INVALID-CHALLENGE)))
  )
    (asserts! (>= (len (get factors-verified challenge)) (get factors-required challenge)) (err ERR-INSUFFICIENT-FACTORS))
    (map-delete challenge-store { vault-id: vault-id, nonce: nonce })
    (reset-failed-attempts vault-id)
    (ok true)
  )
)

(define-public (emergency-recovery
  (vault-id uint)
  (recovery-code (buff 8))
  (new-owner principal)
)
  (let ((vault (unwrap! (map-get? vault-mfa vault-id) (err ERR-INVALID-VAULT-ID))))
    (asserts! (get enabled vault) (err ERR-MFA-NOT-ENABLED))
    (let ((recovery-factor (unwrap! (map-get? mfa-factors { vault-id: vault-id, factor-type: MFA-TYPE-RECOVERY }) (err ERR-FACTOR-NOT-FOUND))))
      (asserts! (is-eq (get recovery-code recovery-factor) (some recovery-code)) (err ERR-INVALID-RECOVERY))
      (map-set vault-mfa vault-id
        (merge vault {
          owner: new-owner,
          failed-attempts: u0,
          locked-until: none
        })
      )
      (map-delete mfa-factors { vault-id: vault-id, factor-type: MFA-TYPE-RECOVERY })
      (ok true)
    )
  )
)

(define-public (initialize-vault-mfa (vault-id uint) (owner principal))
  (let ((existing (map-get? vault-mfa vault-id)))
    (asserts! (is-none existing) (err ERR-INVALID-VAULT-ID))
    (ok (map-set vault-mfa vault-id
      {
        owner: owner,
        enabled: false,
        threshold: u0,
        failed-attempts: u0,
        locked-until: none,
        last-challenge: none,
        challenge-nonce: none,
        factors: (list )
      }
    ))
  )
)