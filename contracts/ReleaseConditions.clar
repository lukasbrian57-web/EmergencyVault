(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-VAULT-ID u101)
(define-constant ERR-INVALID-CONDITION-TYPE u102)
(define-constant ERR-CONDITION-NOT-MET u103)
(define-constant ERR-INVALID-BLOCK-HEIGHT u104)
(define-constant ERR-INVALID-ORACLE-KEY u105)
(define-constant ERR-INVALID-GUARDIAN-COUNT u106)
(define-constant ERR-INVALID-THRESHOLD u107)
(define-constant ERR-INVALID-EMERGENCY-TYPE u108)
(define-constant ERR-INVALID-COOLDOWN u109)
(define-constant ERR-INVALID-EXPIRY u110)
(define-constant ERR-INVALID-PARAMETER u111)
(define-constant ERR-INVALID-STATE u112)
(define-constant ERR-ORACLE-NOT-SET u113)
(define-constant ERR-INVALID-MFA-TYPE u114)
(define-constant ERR-INVALID-PROOF u115)
(define-constant ERR-INVALID-SIGNATURE u116)
(define-constant ERR-INVALID-NONCE u117)
(define-constant ERR-EXPIRED-PROOF u118)
(define-constant ERR-REPLAY-ATTACK u119)

(define-constant CONDITION-TIMELOCK u1)
(define-constant CONDITION-GUARDIAN-APPROVAL u2)
(define-constant CONDITION-EMERGENCY-ORACLE u3)
(define-constant CONDITION-MFA-CHALLENGE u4)
(define-constant CONDITION-COMBINED u5)

(define-constant ORACLE-KEY-EMERGENCY "emergency-event")
(define-constant ORACLE-KEY-DISASTER "natural-disaster")
(define-constant ORACLE-KEY-INCAPACITY "user-incapacity")

(define-data-var oracle-contract (optional principal) none)
(define-data-var next-vault-id uint u0)
(define-data-var global-cooldown uint u144)
(define-data-var max-guardians uint u7)
(define-data-var min-approval-threshold uint u2)

(define-map vault-conditions
  uint
  {
    condition-type: uint,
    param-a: uint,
    param-b: uint,
    param-c: uint,
    active: bool,
    created-at: uint,
    last-triggered: uint,
    cooldown-end: uint,
    expiry-block: uint
  }
)

(define-map guardian-approvals
  { vault-id: uint, guardian: principal }
  { approved: bool, timestamp: uint }
)

(define-map oracle-triggers
  (string-ascii 50)
  { active: bool, last-updated: uint, source: principal }
)

(define-map mfa-nonces
  { vault-id: uint, user: principal }
  uint
)

(define-map combined-conditions
  uint
  (list 5 uint)
)

(define-read-only (get-vault-condition (vault-id uint))
  (map-get? vault-conditions vault-id)
)

(define-read-only (get-guardian-approval (vault-id uint) (guardian principal))
  (map-get? guardian-approvals { vault-id: vault-id, guardian: guardian })
)

(define-read-only (get-oracle-trigger (key (string-ascii 50)))
  (map-get? oracle-triggers key)
)

(define-read-only (get-mfa-nonce (vault-id uint) (user principal))
  (map-get? mfa-nonces { vault-id: vault-id, user: user })
)

(define-read-only (is-oracle-set)
  (is-some (var-get oracle-contract))
)

(define-private (validate-condition-type (ctype uint))
  (match ctype
    CONDITION-TIMELOCK (ok true)
    CONDITION-GUARDIAN-APPROVAL (ok true)
    CONDITION-EMERGENCY-ORACLE (ok true)
    CONDITION-MFA-CHALLENGE (ok true)
    CONDITION-COMBINED (ok true)
    (err ERR-INVALID-CONDITION-TYPE)
  )
)

(define-private (validate-block-height (height uint))
  (if (> height block-height)
      (ok true)
      (err ERR-INVALID-BLOCK-HEIGHT)
  )
)

(define-private (validate-guardian-count (count uint))
  (if (and (> count u0) (<= count (var-get max-guardians)))
      (ok true)
      (err ERR-INVALID-GUARDIAN-COUNT)
  )
)

(define-private (validate-threshold (threshold uint) (total uint))
  (if (and (> threshold u0) (<= threshold total))
      (ok true)
      (err ERR-INVALID-THRESHOLD)
  )
)

(define-private (validate-emergency-type (etype (string-ascii 50)))
  (if (or
        (is-eq etype ORACLE-KEY-EMERGENCY)
        (is-eq etype ORACLE-KEY-DISASTER)
        (is-eq etype ORACLE-KEY-INCAPACITY))
      (ok true)
      (err ERR-INVALID-EMERGENCY-TYPE)
  )
)

(define-private (validate-cooldown (cooldown uint))
  (if (<= cooldown u10080)
      (ok true)
      (err ERR-INVALID-COOLDOWN)
  )
)

(define-private (validate-expiry (expiry uint))
  (if (> expiry block-height)
      (ok true)
      (err ERR-INVALID-EXPIRY)
  )
)

(define-private (is-cooldown-active (vault-id uint))
  (match (map-get? vault-conditions vault-id)
    cond (> (get cooldown-end cond) block-height)
    false
  )
)

(define-private (is-expired (vault-id uint))
  (match (map-get? vault-conditions vault-id)
    cond (>= block-height (get expiry-block cond))
    false
  )
)

(define-public (set-oracle-contract (contract principal))
  (begin
    (asserts! (is-eq tx-sender contract-caller) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-none (var-get oracle-contract)) (err ERR-INVALID-STATE))
    (var-set oracle-contract (some contract))
    (ok true)
  )
)

(define-public (register-vault-condition
  (vault-id uint)
  (condition-type uint)
  (param-a uint)
  (param-b uint)
  (param-c uint)
  (cooldown uint)
  (expiry-block uint)
)
  (let ((current-id (var-get next-vault-id)))
    (try! (validate-condition-type condition-type))
    (try! (validate-cooldown cooldown))
    (try! (validate-expiry expiry-block))
    (asserts! (is-eq vault-id current-id) (err ERR-INVALID-VAULT-ID))
    (map-set vault-conditions vault-id
      {
        condition-type: condition-type,
        param-a: param-a,
        param-b: param-b,
        param-c: param-c,
        active: true,
        created-at: block-height,
        last-triggered: u0,
        cooldown-end: u0,
        expiry-block: expiry-block
      }
    )
    (var-set next-vault-id (+ current-id u1))
    (ok vault-id)
  )
)

(define-public (evaluate-timelock (vault-id uint) (current-block uint))
  (match (map-get? vault-conditions vault-id)
    cond
      (if (and
            (is-eq (get condition-type cond) CONDITION-TIMELOCK)
            (>= current-block (get param-a cond))
            (not (is-cooldown-active vault-id))
            (not (is-expired vault-id)))
          (begin
            (map-set vault-conditions vault-id
              (merge cond {
                last-triggered: current-block,
                cooldown-end: (+ current-block (get param-b cond))
              })
            )
            (ok true)
          )
          (err ERR-CONDITION-NOT-MET)
      )
    (err ERR-INVALID-VAULT-ID)
  )
)

(define-public (evaluate-guardian-approval
  (vault-id uint)
  (guardian principal)
  (approval bool)
)
  (match (map-get? vault-conditions vault-id)
    cond
      (if (is-eq (get condition-type cond) CONDITION-GUARDIAN-APPROVAL)
          (let ((total-guardians (get param-a cond))
                (threshold (get param-b cond)))
            (map-set guardian-approvals
              { vault-id: vault-id, guardian: guardian }
              { approved: approval, timestamp: block-height }
            )
            (let ((approvals (fold count-approvals
                                (list guardian)
                                u0)))
              (if (>= approvals threshold)
                  (begin
                    (map-set vault-conditions vault-id
                      (merge cond {
                        last-triggered: block-height,
                        cooldown-end: (+ block-height (get param-c cond))
                      })
                    )
                    (ok approvals)
                  )
                  (ok approvals)
              )
            )
          )
          (err ERR-INVALID-CONDITION-TYPE)
      )
    (err ERR-INVALID-VAULT-ID)
  )
)

(define-public (evaluate-oracle-trigger
  (vault-id uint)
  (event-key (string-ascii 50))
)
  (let ((oracle (var-get oracle-contract)))
    (asserts! (is-some oracle) (err ERR-ORACLE-NOT-SET))
    (try! (validate-emergency-type event-key))
    (match (map-get? oracle-triggers event-key)
      trigger
        (if (and
              (get active trigger)
              (> (get last-updated trigger) (get last-triggered (unwrap! (map-get? vault-conditions vault-id) (err ERR-INVALID-VAULT-ID))))
              (not (is-cooldown-active vault-id))
              (not (is-expired vault-id)))
            (begin
              (map-set vault-conditions vault-id
                (merge (unwrap! (map-get? vault-conditions vault-id) (err ERR-INVALID-VAULT-ID)) {
                  last-triggered: (get last-updated trigger),
                  cooldown-end: (+ (get last-updated trigger) (var-get global-cooldown))
                })
              )
              (ok true)
            )
            (err ERR-CONDITION-NOT-MET)
        )
      (err ERR-INVALID-ORACLE-KEY)
    )
  )
)

(define-public (evaluate-mfa-challenge
  (vault-id uint)
  (user principal)
  (nonce uint)
  (signature (buff 65))
)
  (match (map-get? vault-conditions vault-id)
    cond
      (if (is-eq (get condition-type cond) CONDITION-MFA-CHALLENGE)
          (let ((stored-nonce (default-to u0 (map-get? mfa-nonces { vault-id: vault-id, user: user }))))
            (asserts! (is-eq nonce (+ stored-nonce u1)) (err ERR-INVALID-NONCE))
            (asserts! (> block-height stored-nonce) (err ERR-EXPIRED-PROOF))
            (map-set mfa-nonces { vault-id: vault-id, user: user } nonce)
            (if (is-valid-signature user vault-id nonce signature)
                (begin
                  (map-set vault-conditions vault-id
                    (merge cond {
                      last-triggered: block-height,
                      cooldown-end: (+ block-height (get param-a cond))
                    })
                  )
                  (ok true)
                )
                (err ERR-INVALID-SIGNATURE)
            )
          )
          (err ERR-INVALID-CONDITION-TYPE)
      )
    (err ERR-INVALID-VAULT-ID)
  )
)

(define-private (is-valid-signature
  (user principal)
  (vault-id uint)
  (nonce uint)
  (signature (buff 65))
)
  (let ((message-hash (hash160 (concat (concat user (to-consensus-buff? vault-id)) (to-consensus-buff? nonce)))))
    (is-eq (secp256k1-recover? message-hash signature) (some user))
  )
)

(define-private (count-approvals (guardian principal) (acc uint))
  (match (map-get? guardian-approvals { vault-id: u0, guardian: guardian })
    approval (if (get approved approval) (+ acc u1) acc)
    acc
  )
)

(define-public (register-combined-condition
  (vault-id uint)
  (conditions (list 5 uint))
  (logic-type uint)
)
  (begin
    (asserts! (<= (len conditions) u5) (err ERR-INVALID-PARAMETER))
    (map-set combined-conditions vault-id conditions)
    (ok true)
  )
)

(define-public (deactivate-condition (vault-id uint))
  (match (map-get? vault-conditions vault-id)
    cond
      (begin
        (map-set vault-conditions vault-id
          (merge cond { active: false }))
        (ok true)
      )
    (err ERR-INVALID-VAULT-ID)
  )
)

(define-public (update-global-cooldown (new-cooldown uint))
  (begin
    (try! (validate-cooldown new-cooldown))
    (var-set global-cooldown new-cooldown)
    (ok true)
  )
)

(define-public (update-max-guardians (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-PARAMETER))
    (var-set max-guardians new-max)
    (ok true)
  )
)