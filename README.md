# CarTrace

A blockchain-powered vehicle lifecycle registry that ensures transparent, tamper-proof tracking of a car's history — from manufacturing to resale — using Clarity smart contracts on the Stacks blockchain.

---

## Overview

CarTrace leverages four main smart contracts to create a decentralized, secure, and transparent ecosystem for vehicle history tracking, addressing issues like odometer fraud, incomplete accident records, and ownership disputes:

1. **Vehicle NFT Contract** – Issues NFTs representing unique vehicles tied to VINs.
2. **History Log Contract** – Records and verifies lifecycle events like odometer readings and repairs.
3. **Ownership Transfer Contract** – Manages secure vehicle ownership transfers.
4. **Query Access Contract** – Enables permissioned access to vehicle history data.

---

## Features

- **Vehicle NFTs** tied to VINs for unique digital twins  
- **Immutable history logs** for odometer, repairs, and accidents  
- **Secure ownership transfers** with multi-signature verification  
- **Permissioned data access** for buyers, insurers, and regulators  
- **Fraud detection** through transparent, auditable records  
- **Oracle integration** for real-world data like odometer or service reports  
- **Token incentives** for certified providers to log accurate data  

---

## Smart Contracts

### Vehicle NFT Contract
- Mints NFTs for vehicles using VIN as unique identifier
- Stores initial metadata (e.g., make, model, manufacture date)
- Prevents duplicate VIN registrations

### History Log Contract
- Appends lifecycle events (odometer readings, repairs, accidents)
- Uses oracle or multi-sig for data verification
- Maintains tamper-proof event history

### Ownership Transfer Contract
- Transfers vehicle NFT to new owner
- Requires multi-signature approval (e.g., seller, notary)
- Logs ownership chain on-chain

### Query Access Contract
- Allows permissioned access to vehicle history
- Supports public queries for basic data and private queries for sensitive data
- Integrates with $AUTO token for premium access

---

## Installation

1. Install [Clarinet CLI](https://docs.hiro.so/clarinet/getting-started)
2. Clone this repository:
   ```bash
   git clone https://github.com/yourusername/cartrace.git
   ```
3. Run tests:
    ```bash
    clarinet test
    ```
4. Deploy contracts:
    ```bash
    clarinet deploy
    ```

## Usage

Each smart contract operates independently but integrates with others for a complete vehicle tracking ecosystem. Refer to individual contract documentation for function calls, parameters, and usage examples.

## License

MIT License