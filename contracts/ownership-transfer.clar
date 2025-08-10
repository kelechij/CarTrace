;; CarTrace Ownership Transfer Contract
;; Clarity v2
;; Manages secure vehicle NFT ownership transfers with multi-sig

(define-constant ERR-NOT-AUTHORIZED u300)
(define-constant ERR-NFT-NOT-FOUND u301)
(define-constant ERR-INVALID-VIN u302)
(define-constant ERR-PAUSED u303)
(define-constant ERR-ZERO-ADDRESS u304)
(define-constant ERR-INVALID-SIGNATURE u305)
(define-constant ERR-TRANSFER-PENDING u306)

;; Contract state
(define-data-var admin principal tx-sender)
(define-data-var paused bool false)
(define-data-var oracle principal 'SP000000000000000000002Q6VF78)
(define-data-var min-signatures uint u2)

;; Approved signers (e.g., notaries, DMV)
(define-map approved-signers principal bool)

;; Pending transfers
(define-map pending-transfers 
  { vin: (string-ascii 17) }
  { 
    new-owner: principal, 
    signatures: (list 10 principal), 
    initiated-at: uint 
  }
)

;; Transfer history
(define-map transfer-history 
  { vin: (string-ascii 17), transfer-id: uint }
  { old-owner: principal, new-owner: principal, timestamp: uint }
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

;; Private helper: check approved signer
(define-private (is-approved-signer (signer principal))
  (default-to false (map-get? approved-signers signer))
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

;; Set minimum signatures
(define-public (set-min-signatures (min-sigs uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (> min-sigs u0) (err ERR-INVALID-SIGNATURE))
    (var-set min-signatures min-sigs)
    (ok true)
  )
)

;; Add approved signer
(define-public (add-signer (signer principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq signer 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (map-set approved-signers signer true)
    (ok true)
  )
)

;; Remove approved signer
(define-public (remove-signer (signer principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (map-delete approved-signers signer)
    (ok true)
  )
)

;; Initiate transfer
(define-public (initiate-transfer (vin (string-ascii 17)) (new-owner principal))
  (begin
    (ensure-not-paused)
    (asserts! (is-valid-vin vin) (err ERR-INVALID-VIN))
    (asserts! (not (is-eq new-owner 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (asserts! (is-none (map-get? pending-transfers { vin: vin })) (err ERR-TRANSFER-PENDING))
    (match (contract-call? .vehicle-nft get-owner vin)
      owner 
      (begin
        (asserts! (is-eq tx-sender owner) (err ERR-NOT-AUTHORIZED))
        (map-set pending-transfers 
          { vin: vin }
          { new-owner: new-owner, signatures: (list tx-sender), initiated-at: block-height }
        )
        (ok true)
      )
      error (err error)
    )
  )
)

;; Sign transfer
(define-public (sign-transfer (vin (string-ascii 17)))
  (begin
    (ensure-not-paused)
    (asserts! (is-valid-vin vin) (err ERR-INVALID-VIN))
    (asserts! (or (is-approved-signer tx-sender) (is-eq tx-sender (var-get oracle))) (err ERR-NOT-AUTHORIZED))
    (match (map-get? pending-transfers { vin: vin })
      transfer 
      (begin
        (asserts! (not (is-some (index-of (get signatures transfer) tx-sender))) (err ERR-INVALID-SIGNATURE))
        (let ((new-signatures (unwrap! (as-max-len? (append (get signatures transfer) tx-sender) u10) (err ERR-INVALID-SIGNATURE))))
          (map-set pending-transfers 
            { vin: vin }
            (merge transfer { signatures: new-signatures })
          )
          (ok true)
        )
      )
      (err ERR-NFT-NOT-FOUND)
    )
  )
)

;; Finalize transfer
(define-public (finalize-transfer (vin (string-ascii 17)))
  (begin
    (ensure-not-paused)
    (asserts! (is-valid-vin vin) (err ERR-INVALID-VIN))
    (match (map-get? pending-transfers { vin: vin })
      transfer 
      (begin
        (asserts! (>= (len (get signatures transfer)) (var-get min-signatures)) (err ERR-INVALID-SIGNATURE))
        (try! (contract-call? .vehicle-nft update-metadata 
          vin 
          (get make (unwrap! (contract-call? .vehicle-nft get-vehicle vin) (err ERR-NFT-NOT-FOUND)))
          (get model (unwrap! (contract-call? .vehicle-nft get-vehicle vin) (err ERR-NFT-NOT-FOUND)))
          (get year (unwrap! (contract-call? .vehicle-nft get-vehicle vin) (err ERR-NFT-NOT-FOUND)))
        ))
        (map-set transfer-history 
          { vin: vin, transfer-id: (+ (var-get min-signatures) u1) }
          { old-owner: (get owner (unwrap! (contract-call? .vehicle-nft get-vehicle vin) (err ERR-NFT-NOT-FOUND))), 
            new-owner: (get new-owner transfer), 
            timestamp: block-height }
        )
        (map-delete pending-transfers { vin: vin })
        (ok true)
      )
      (err ERR-NFT_NOT_FOUND)
    )
  )
)

;; Read-only: get pending transfer
(define-read-only (get-pending-transfer (vin (string-ascii 17)))
  (match (map-get? pending-transfers { vin: vin })
    transfer (ok transfer)
    (err ERR-NFT-NOT-FOUND)
  )
)

;; Read-only: get transfer history
(define-read-only (get-transfer-history (vin (string-ascii 17)) (transfer-id uint))
  (match (map-get? transfer-history { vin: vin, transfer-id: transfer-id })
    history (ok history)
    (err ERR-NFT-NOT-FOUND)
  )
)

;; Read-only: check if signer
(define-read-only (is-signer (signer principal))
  (ok (default-to false (map-get? approved-signers signer)))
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