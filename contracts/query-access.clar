;; CarTrace Query Access Contract
;; Clarity v2
;; Manages permissioned access to vehicle history data with token incentives

(define-constant ERR-NOT-AUTHORIZED u400)
(define-constant ERR-NFT-NOT-FOUND u401)
(define-constant ERR-INVALID-VIN u402)
(define-constant ERR-PAUSED u403)
(define-constant ERR-ZERO-ADDRESS u404)
(define-constant ERR-INSUFFICIENT-TOKENS u405)
(define-constant ERR-INVALID-REQUEST u406)

;; Contract state
(define-data-var admin principal tx-sender)
(define-data-var paused bool false)
(define-data-var token-contract principal 'SP000000000000000000002Q6VF78) ;; Placeholder for $AUTO token
(define-data-var premium-access-fee uint u1000) ;; 1000 $AUTO tokens
(define-data-var public-access-limit uint u5) ;; Max 5 public queries per block

;; Approved queriers (e.g., insurers, regulators)
(define-map approved-queriers principal bool)

;; Query limits per principal
(define-map query-counts { user: principal, block: uint } uint)

;; Query log
(define-map query-logs 
  { vin: (string-ascii 17), query-id: uint }
  { requester: principal, timestamp: uint, premium: bool }
)

;; Private helper: validate VIN
(define-private (is-valid-vin (vin (string-ascii 17)))
  (and 
    (is-some (string-to-ascii vin))
    (is-eq (len vin) u17)
  )
)

;; Private helper: check admin
(define-private (is-admin)
  (is-eq tx-sender (var-get admin))
)

;; Private helper: check approved querier
(define-private (is-approved-querier (querier principal))
  (default-to false (map-get? approved-queriers querier))
)

;; Private helper: ensure not paused
(define-private (ensure-not-paused)
  (asserts! (not (var-get paused)) (err ERR-PAUSED))
)

;; Transfer admin rights
(define-public (transfer-admin (new-admin principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq new-admin 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (var-set admin new-admin)
    (ok true)
  )
)

;; Set token contract
(define-public (set-token-contract (new-token principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq new-token 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (var-set token-contract new-token)
    (ok true)
  )
)

;; Pause/unpause contract
(define-public (set-paused (pause bool))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (var-set paused pause)
    (ok pause)
  )
)

;; Set premium access fee
(define-public (set-premium-fee (fee uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (> fee u0) (err ERR-INVALID-REQUEST))
    (var-set premium-access-fee fee)
    (ok true)
  )
)

;; Set public access limit
(define-public (set-public-limit (limit uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (> limit u0) (err ERR-INVALID-REQUEST))
    (var-set public-access-limit limit)
    (ok true)
  )
)

;; Add approved querier
(define-public (add-querier (querier principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq querier 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (map-set approved-queriers querier true)
    (ok true)
  )
)

;; Remove approved querier
(define-public (remove-querier (querier principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (map-delete approved-queriers querier)
    (ok true)
  )
)

;; Query public vehicle data
(define-public (query-public (vin (string-ascii 17)))
  (begin
    (ensure-not-paused)
    (asserts! (is-valid-vin vin) (err ERR-INVALID-VIN))
    (let ((current-count (default-to u0 (map-get? query-counts { user: tx-sender, block: block-height }))))
      (asserts! (< current-count (var-get public-access-limit)) (err ERR-INVALID-REQUEST))
      (match (contract-call? .vehicle-nft get-vehicle vin)
        vehicle 
        (begin
          (map-set query-counts { user: tx-sender, block: block-height } (+ current-count u1))
          (map-set query-logs 
            { vin: vin, query-id: (+ current-count u1) }
            { requester: tx-sender, timestamp: block-height, premium: false }
          )
          (ok vehicle)
        )
        error (err error)
      )
    )
  )
)

;; Query premium vehicle data (requires $AUTO tokens)
(define-public (query-premium (vin (string-ascii 17)))
  (begin
    (ensure-not-paused)
    (asserts! (is-valid-vin vin) (err ERR-INVALID-VIN))
    (asserts! (or (is-approved-querier tx-sender) (is-admin)) (err ERR-NOT-AUTHORIZED))
    (try! (contract-call? .token transfer (var-get premium-access-fee) tx-sender (var-get admin)))
    (match (contract-call? .vehicle-nft get-vehicle vin)
      vehicle 
      (begin
        (map-set query-logs 
          { vin: vin, query-id: (+ (default-to u0 (map-get? query-counts { user: tx-sender, block: block-height })) u1) }
          { requester: tx-sender, timestamp: block-height, premium: true }
        )
        (ok vehicle)
      )
      error (err error)
    )
  )
)

;; Read-only: get query log
(define-read-only (get-query-log (vin (string-ascii 17)) (query-id uint))
  (match (map-get? query-logs { vin: vin, query-id: query-id })
    log (ok log)
    (err ERR-NFT-NOT-FOUND)
  )
)

;; Read-only: get query count
(define-read-only (get-query-count (user principal) (block uint))
  (ok (default-to u0 (map-get? query-counts { user: user, block: block })))
)

;; Read-only: check if querier
(define-read-only (is-querier (querier principal))
  (ok (default-to false (map-get? approved-queriers querier)))
)

;; Read-only: get admin
(define-read-only (get-admin)
  (ok (var-get admin))
)

;; Read-only: get token contract
(define-read-only (get-token-contract)
  (ok (var-get token-contract))
)

;; Read-only: get premium fee
(define-read-only (get-premium-fee)
  (ok (var-get premium-access-fee))
)

;; Read-only: get public limit
(define-read-only (get-public-limit)
  (ok (var-get public-access-limit))
)

;; Read-only: check if paused
(define-read-only (is-paused)
  (ok (var-get paused))
)