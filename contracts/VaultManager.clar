(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-OWNER u101)
(define-constant ERR-INVALID-AMOUNT u102)
(define-constant ERR-INVALID-LOCK-PERIOD u103)
(define-constant ERR-INVALID-CONDITION-TYPE u104)
(define-constant ERR-INVALID-CONDITION-PARAM u105)
(define-constant ERR-VAULT-ALREADY-EXISTS u106)
(define-constant ERR-VAULT-NOT-FOUND u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-MIN-DEPOSIT u110)
(define-constant ERR-INVALID-MAX-WITHDRAW u111)
(define-constant ERR-VAULT-UPDATE-NOT-ALLOWED u112)
(define-constant ERR-INVALID-UPDATE-PARAM u113)
(define-constant ERR-MAX-VAULTS-EXCEEDED u114)
(define-constant ERR-INVALID-VAULT-TYPE u115)
(define-constant ERR-INVALID-INTEREST-RATE u116)
(define-constant ERR-INVALID-GRACE-PERIOD u117)
(define-constant ERR-INVALID-LOCATION u118)
(define-constant ERR-INVALID-CURRENCY u119)
(define-constant ERR-INVALID-STATUS u120)
(define-constant ERR-DEPOSIT-FAILED u121)
(define-constant ERR-WITHDRAW-NOT-ALLOWED u122)
(define-constant ERR-CONDITION-NOT-MET u123)
(define-constant ERR-INVALID-BENEFICIARY u124)
(define-constant ERR-INVALID-THRESHOLD u125)

(define-data-var next-vault-id uint u0)
(define-data-var max-vaults uint u10000)
(define-data-var creation-fee uint u500)
(define-data-var authority-contract (optional principal) none)

(define-map vaults
  uint
  {
    owner: principal,
    balance: uint,
    lock-period: uint,
    condition-type: (string-utf8 50),
    condition-param: uint,
    timestamp: uint,
    creator: principal,
    vault-type: (string-utf8 50),
    interest-rate: uint,
    grace-period: uint,
    location: (string-utf8 100),
    currency: (string-utf8 20),
    status: bool,
    min-deposit: uint,
    max-withdraw: uint,
    beneficiary: (optional principal),
    release-threshold: uint
  }
)

(define-map vaults-by-owner
  principal
  uint)

(define-map vault-updates
  uint
  {
    update-balance: uint,
    update-lock-period: uint,
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-vault (id uint))
  (map-get? vaults id)
)

(define-read-only (get-vault-updates (id uint))
  (map-get? vault-updates id)
)

(define-read-only (is-vault-registered (owner principal))
  (is-some (map-get? vaults-by-owner owner))
)

(define-private (validate-owner (owner principal))
  (if (not (is-eq owner tx-sender))
      (err ERR-INVALID-OWNER)
      (ok true))
)

(define-private (validate-amount (amount uint))
  (if (> amount u0)
      (ok true)
      (err ERR-INVALID-AMOUNT))
)

(define-private (validate-lock-period (period uint))
  (if (> period u0)
      (ok true)
      (err ERR-INVALID-LOCK-PERIOD))
)

(define-private (validate-condition-type (ctype (string-utf8 50)))
  (if (or (is-eq ctype "time") (is-eq ctype "event") (is-eq ctype "guardian"))
      (ok true)
      (err ERR-INVALID-CONDITION-TYPE))
)

(define-private (validate-condition-param (param uint))
  (if (> param u0)
      (ok true)
      (err ERR-INVALID-CONDITION-PARAM))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-vault-type (vtype (string-utf8 50)))
  (if (or (is-eq vtype "emergency") (is-eq vtype "savings") (is-eq vtype "inheritance"))
      (ok true)
      (err ERR-INVALID-VAULT-TYPE))
)

(define-private (validate-interest-rate (rate uint))
  (if (<= rate u10)
      (ok true)
      (err ERR-INVALID-INTEREST-RATE))
)

(define-private (validate-grace-period (period uint))
  (if (<= period u14)
      (ok true)
      (err ERR-INVALID-GRACE-PERIOD))
)

(define-private (validate-location (loc (string-utf8 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (validate-currency (cur (string-utf8 20)))
  (if (or (is-eq cur "STX") (is-eq cur "SIP10"))
      (ok true)
      (err ERR-INVALID-CURRENCY))
)

(define-private (validate-min-deposit (min uint))
  (if (> min u0)
      (ok true)
      (err ERR-INVALID-MIN-DEPOSIT))
)

(define-private (validate-max-withdraw (max uint))
  (if (> max u0)
      (ok true)
      (err ERR-INVALID-MAX-WITHDRAW))
)

(define-private (validate-beneficiary (ben (optional principal)))
  (match ben
    p (if (not (is-eq p tx-sender))
        (ok true)
        (err ERR-INVALID-BENEFICIARY))
    (ok true))
)

(define-private (validate-threshold (thresh uint))
  (if (and (> thresh u0) (<= thresh u100))
      (ok true)
      (err ERR-INVALID-THRESHOLD))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-vaults (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-MAX-VAULTS-EXCEEDED))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-vaults new-max)
    (ok true)
  )
)

(define-public (set-creation-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set creation-fee new-fee)
    (ok true)
  )
)

(define-public (create-vault
  (lock-period uint)
  (condition-type (string-utf8 50))
  (condition-param uint)
  (vault-type (string-utf8 50))
  (interest-rate uint)
  (grace-period uint)
  (location (string-utf8 100))
  (currency (string-utf8 20))
  (min-deposit uint)
  (max-withdraw uint)
  (beneficiary (optional principal))
  (release-threshold uint)
)
  (let (
        (next-id (var-get next-vault-id))
        (current-max (var-get max-vaults))
        (authority (var-get authority-contract))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-VAULTS-EXCEEDED))
    (try! (validate-lock-period lock-period))
    (try! (validate-condition-type condition-type))
    (try! (validate-condition-param condition-param))
    (try! (validate-vault-type vault-type))
    (try! (validate-interest-rate interest-rate))
    (try! (validate-grace-period grace-period))
    (try! (validate-location location))
    (try! (validate-currency currency))
    (try! (validate-min-deposit min-deposit))
    (try! (validate-max-withdraw max-withdraw))
    (try! (validate-beneficiary beneficiary))
    (try! (validate-threshold release-threshold))
    (asserts! (is-none (map-get? vaults-by-owner tx-sender)) (err ERR-VAULT-ALREADY-EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get creation-fee) tx-sender authority-recipient))
    )
    (map-set vaults next-id
      {
        owner: tx-sender,
        balance: u0,
        lock-period: lock-period,
        condition-type: condition-type,
        condition-param: condition-param,
        timestamp: block-height,
        creator: tx-sender,
        vault-type: vault-type,
        interest-rate: interest-rate,
        grace-period: grace-period,
        location: location,
        currency: currency,
        status: true,
        min-deposit: min-deposit,
        max-withdraw: max-withdraw,
        beneficiary: beneficiary,
        release-threshold: release-threshold
      }
    )
    (map-set vaults-by-owner tx-sender next-id)
    (var-set next-vault-id (+ next-id u1))
    (print { event: "vault-created", id: next-id })
    (ok next-id)
  )
)

(define-public (deposit-to-vault (vault-id uint) (amount uint))
  (let ((vault (map-get? vaults vault-id)))
    (match vault
      v
        (begin
          (asserts! (is-eq (get owner v) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-amount amount))
          (asserts! (>= amount (get min-deposit v)) (err ERR-INVALID-AMOUNT))
          (try! (stx-transfer? amount tx-sender contract-caller))
          (map-set vaults vault-id
            (merge v { balance: (+ (get balance v) amount) })
          )
          (print { event: "deposit-made", id: vault-id, amount: amount })
          (ok true)
        )
      (err ERR-VAULT-NOT-FOUND)
    )
  )
)

(define-public (request-release (vault-id uint) (amount uint))
  (let ((vault (map-get? vaults vault-id)))
    (match vault
      v
        (begin
          (asserts! (is-eq (get owner v) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-amount amount))
          (asserts! (<= amount (get balance v)) (err ERR-INVALID-AMOUNT))
          (asserts! (<= amount (get max-withdraw v)) (err ERR-INVALID-AMOUNT))
          (asserts! (>= block-height (+ (get timestamp v) (get lock-period v))) (err ERR-WITHDRAW-NOT-ALLOWED))
          (if (is-eq (get condition-type v) "time")
              (asserts! (>= block-height (get condition-param v)) (err ERR-CONDITION-NOT-MET))
              (ok true)
          )
          (try! (as-contract (stx-transfer? amount tx-sender (get owner v))))
          (map-set vaults vault-id
            (merge v { balance: (- (get balance v) amount) })
          )
          (print { event: "release-requested", id: vault-id, amount: amount })
          (ok true)
        )
      (err ERR-VAULT-NOT-FOUND)
    )
  )
)

(define-public (update-vault
  (vault-id uint)
  (update-lock-period uint)
  (update-balance uint)
)
  (let ((vault (map-get? vaults vault-id)))
    (match vault
      v
        (begin
          (asserts! (is-eq (get creator v) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-lock-period update-lock-period))
          (try! (validate-amount update-balance))
          (map-set vaults vault-id
            {
              owner: (get owner v),
              balance: update-balance,
              lock-period: update-lock-period,
              condition-type: (get condition-type v),
              condition-param: (get condition-param v),
              timestamp: block-height,
              creator: (get creator v),
              vault-type: (get vault-type v),
              interest-rate: (get interest-rate v),
              grace-period: (get grace-period v),
              location: (get location v),
              currency: (get currency v),
              status: (get status v),
              min-deposit: (get min-deposit v),
              max-withdraw: (get max-withdraw v),
              beneficiary: (get beneficiary v),
              release-threshold: (get release-threshold v)
            }
          )
          (map-set vault-updates vault-id
            {
              update-balance: update-balance,
              update-lock-period: update-lock-period,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "vault-updated", id: vault-id })
          (ok true)
        )
      (err ERR-VAULT-NOT-FOUND)
    )
  )
)

(define-public (get-vault-count)
  (ok (var-get next-vault-id))
)

(define-public (check-vault-existence (owner principal))
  (ok (is-vault-registered owner))
)