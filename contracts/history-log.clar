;; CarTrace History Log Contract
;; Clarity v2
;; Logs and verifies vehicle lifecycle events (odometer, repairs, accidents)

(define-constant ERR-NOT-AUTHORIZED u200)
(define-constant ERR-NFT-NOT-FOUND u201)
(define-constant ERR-INVALID-VIN u202)
(define-constant ERR-PAUSED u203)
(define-constant ERR-INVALID-EVENT u204)
(define-constant ERR-ZERO-ADDRESS u205)
(define-constant ERR-INVALID-ORACLE-DATA u206)

;; Contract state
(define-data-var admin principal tx-sender)
(define-data-var paused bool false)
(define-data-var oracle principal 'SP000000000000000000002Q6VF78)
(define-data-var event-counter uint u0)

;; Approved event reporters (e.g., mechanics, insurers)
(define-map approved-reporters principal bool)

;; Event types
(define-constant EVENT-ODOMETER u1)
(define-constant EVENT-REPAIR u2)
(define-constant EVENT-ACCIDENT u3)

;; Event log structure
(define-map event-logs 
  { vin: (string-ascii 17), event-id: uint }
  { 
    event-type: uint, 
    timestamp: uint, 
    reporter: principal, 
    data: (string-ascii 256), 
    verified: bool 
  }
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

;; Private helper: check approved reporter
(define-private (is-approved-reporter (reporter principal))
  (default-to false (map-get? approved-reporters reporter))
)

;; Private helper: ensure not paused
(define-private (ensure-not-paused)
  (asserts! (not (var-get paused)) (err ERR-PAUSED))
)

;; Private helper: validate event data
(define-private (is-valid-event-data (event-type uint) (data (string-ascii 256)))
  (and 
    (or 
      (is-eq event-type EVENT-ODOMETER) 
      (is-eq event-type EVENT-REPAIR) 
      (is-eq event-type EVENT-ACCIDENT)
    )
    (> (len data) u0)
  )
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

;; Set oracle address
(define-public (set-oracle (new-oracle principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq new-oracle 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (var-set oracle new-oracle)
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

;; Add approved reporter
(define-public (add-reporter (reporter principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq reporter 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (map-set approved-reporters reporter true)
    (ok true)
  )
)

;; Remove approved reporter
(define-public (remove-reporter (reporter principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (map-delete approved-reporters reporter)
    (ok true)
  )
)

;; Log event (by approved reporter or oracle)
(define-public (log-event 
  (vin (string-ascii 17)) 
  (event-type uint) 
  (data (string-ascii 256)))
  (begin
    (ensure-not-paused)
    (asserts! (is-valid-vin vin) (err ERR-INVALID-VIN))
    (asserts! (is-valid-event-data event-type data) (err ERR-INVALID-EVENT))
    (asserts! (or (is-approved-reporter tx-sender) (is-eq tx-sender (var-get oracle))) (err ERR-NOT-AUTHORIZED))
    (let ((new-event-id (+ (var-get event-counter) u1)))
      (map-set event-logs 
        { vin: vin, event-id: new-event-id }
        { event-type: event-type, timestamp: block-height, reporter: tx-sender, data: data, verified: (is-eq tx-sender (var-get oracle)) }
      )
      (var-set event-counter new-event-id)
      (ok new-event-id)
    )
  )
)

;; Verify event (oracle only)
(define-public (verify-event (vin (string-ascii 17)) (event-id uint))
  (begin
    (ensure-not-paused)
    (asserts! (is-eq tx-sender (var-get oracle)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-valid-vin vin) (err ERR-INVALID-VIN))
    (match (map-get? event-logs { vin: vin, event-id: event-id })
      event 
      (begin
        (map-set event-logs 
          { vin: vin, event-id: event-id }
          (merge event { verified: true })
        )
        (ok true)
      )
      (err ERR-NFT-NOT-FOUND)
    )
  )
)

;; Read-only: get event
(define-read-only (get-event (vin (string-ascii 17)) (event-id uint))
  (match (map-get? event-logs { vin: vin, event-id: event-id })
    event (ok event)
    (err ERR-NFT-NOT-FOUND)
  )
)

;; Read-only: get event count
(define-read-only (get-event-count)
  (ok (var-get event-counter))
)

;; Read-only: check if reporter
(define-read-only (is-reporter (reporter principal))
  (ok (default-to false (map-get? approved-reporters reporter)))
)

;; Read-only: get admin
(define-read-only (get-admin)
  (ok (var-get admin))
)

;; Read-only: get oracle
(define-read-only (get-oracle)
  (ok (var-get oracle))
)

;; Read-only: check if paused
(define-read-only (is-paused)
  (ok (var-get paused))
)