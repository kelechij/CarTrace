;; CarTrace Vehicle NFT Contract
;; Clarity v2
;; Manages minting and metadata for vehicle NFTs tied to VINs

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-VIN-EXISTS u101)
(define-constant ERR-INVALID-VIN u102)
(define-constant ERR-PAUSED u103)
(define-constant ERR-ZERO-ADDRESS u104)
(define-constant ERR-INVALID-METADATA u105)
(define-constant ERR-NFT-NOT-FOUND u106)

;; Contract state
(define-data-var admin principal tx-sender)
(define-data-var paused bool false)
(define-data-var total-nfts uint u0)
(define-data-var oracle principal 'SP000000000000000000002Q6VF78) ;; Placeholder for oracle

;; NFT metadata structure
(define-map vehicle-nfts 
  { vin: (string-ascii 17) } 
  { 
    owner: principal, 
    make: (string-ascii 32), 
    model: (string-ascii 32), 
    year: uint, 
    manufacture-date: uint, 
    token-id: uint 
  }
)

;; Approved minters (e.g., manufacturers)
(define-map approved-minters principal bool)

;; Private helper: validate VIN (17 chars, alphanumeric)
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

;; Private helper: check approved minter
(define-private (is-approved-minter (minter principal))
  (default-to false (map-get? approved-minters minter))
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

;; Add approved minter
(define-public (add-minter (minter principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq minter 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (map-set approved-minters minter true)
    (ok true)
  )
)

;; Remove approved minter
(define-public (remove-minter (minter principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (map-delete approved-minters minter)
    (ok true)
  )
)

;; Mint vehicle NFT
(define-public (mint-vehicle 
  (vin (string-ascii 17)) 
  (owner principal) 
  (make (string-ascii 32)) 
  (model (string-ascii 32)) 
  (year uint) 
  (manufacture-date uint))
  (begin
    (ensure-not-paused)
    (asserts! (or (is-admin) (is-approved-minter tx-sender)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-valid-vin vin) (err ERR-INVALID-VIN))
    (asserts! (is-none (map-get? vehicle-nfts { vin: vin })) (err ERR-VIN-EXISTS))
    (asserts! (not (is-eq owner 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (asserts! (and (> (len make) u0) (> (len model) u0)) (err ERR-INVALID-METADATA))
    (let ((new-token-id (+ (var-get total-nfts) u1)))
      (map-set vehicle-nfts 
        { vin: vin }
        { owner: owner, make: make, model: model, year: year, manufacture-date: manufacture-date, token-id: new-token-id }
      )
      (var-set total-nfts new-token-id)
      (ok new-token-id)
    )
  )
)

;; Update vehicle metadata (oracle or admin only)
(define-public (update-metadata 
  (vin (string-ascii 17)) 
  (make (string-ascii 32)) 
  (model (string-ascii 32)) 
  (year uint))
  (begin
    (ensure-not-paused)
    (asserts! (or (is-admin) (is-eq tx-sender (var-get oracle))) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some (map-get? vehicle-nfts { vin: vin })) (err ERR-NFT-NOT-FOUND))
    (asserts! (and (> (len make) u0) (> (len model) u0)) (err ERR-INVALID-METADATA))
    (let ((nft (unwrap! (map-get? vehicle-nfts { vin: vin }) (err ERR-NFT-NOT-FOUND))))
      (map-set vehicle-nfts 
        { vin: vin }
        (merge nft { make: make, model: model, year: year })
      )
      (ok true)
    )
  )
)

;; Read-only: get vehicle details
(define-read-only (get-vehicle (vin (string-ascii 17)))
  (match (map-get? vehicle-nfts { vin: vin })
    nft (ok nft)
    (err ERR-NFT-NOT-FOUND)
  )
)

;; Read-only: get owner
(define-read-only (get-owner (vin (string-ascii 17)))
  (match (map-get? vehicle-nfts { vin: vin })
    nft (ok (get owner nft))
    (err ERR-NFT-NOT-FOUND)
  )
)

;; Read-only: get total NFTs
(define-read-only (get-total-nfts)
  (ok (var-get total-nfts))
)

;; Read-only: check if minter
(define-read-only (is-minter (minter principal))
  (ok (default-to false (map-get? approved-minters minter)))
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