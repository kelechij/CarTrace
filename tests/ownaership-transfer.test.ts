import { describe, it, expect, beforeEach } from "vitest";

interface OwnershipTransfer {
  admin: string;
  paused: boolean;
  oracle: string;
  minSignatures: bigint;
  approvedSigners: Map<string, boolean>;
  pendingTransfers: Map<string, { newOwner: string; signatures: string[]; initiatedAt: bigint }>;
  transferHistory: Map<string, { oldOwner: string; newOwner: string; timestamp: bigint }>;
}

const mockContract: OwnershipTransfer = {
  admin: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
  paused: false,
  oracle: "SP000000000000000000002Q6VF78",
  minSignatures: 2n,
  approvedSigners: new Map(),
  pendingTransfers: new Map(),
  transferHistory: new Map(),
};

const ERR_NOT_AUTHORIZED = 300;
const ERR_NFT_NOT_FOUND = 301;
const ERR_INVALID_VIN = 302;
const ERR_PAUSED = 303;
const ERR_ZERO_ADDRESS = 304;
const ERR_INVALID_SIGNATURE = 305;
const ERR_TRANSFER_PENDING = 306;

// Mock vehicle-nft contract
const mockVehicleNFT = {
  vehicleNfts: new Map<string, { owner: string; make: string; model: string; year: bigint }>(),
  getOwner(vin: string) {
    const nft = this.vehicleNfts.get(vin);
    return nft ? { value: nft.owner } : { error: ERR_NFT_NOT_FOUND };
  },
  updateMetadata(vin: string, make: string, model: string, year: bigint) {
    const nft = this.vehicleNfts.get(vin);
    if (!nft) return { error: ERR_NFT_NOT_FOUND };
    return { value: true };
  },
};

const mockOwnershipTransfer = {
  isAdmin(caller: string) {
    return caller === mockContract.admin;
  },

  isApprovedSigner(signer: string) {
    return mockContract.approvedSigners.get(signer) || false;
  },

  setPaused(caller: string, pause: boolean) {
    if (!this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    mockContract.paused = pause;
    return { value: pause };
  },

  addSigner(caller: string, signer: string) {
    if (!this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    if (signer === "SP000000000000000000002Q6VF78") return { error: ERR_ZERO_ADDRESS };
    mockContract.approvedSigners.set(signer, true);
    return { value: true };
  },

  initiateTransfer(caller: string, vin: string, newOwner: string) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (vin.length !== 17) return { error: ERR_INVALID_VIN };
    if (newOwner === "SP000000000000000000002Q6VF78") return { error: ERR_ZERO_ADDRESS };
    if (mockContract.pendingTransfers.has(vin)) return { error: ERR_TRANSFER_PENDING };
    const ownerResult = mockVehicleNFT.getOwner(vin);
    if ("error" in ownerResult) return ownerResult;
    if (caller !== ownerResult.value) return { error: ERR_NOT_AUTHORIZED };
    mockContract.pendingTransfers.set(vin, { newOwner, signatures: [caller], initiatedAt: 100n });
    return { value: true };
  },

  signTransfer(caller: string, vin: string) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (vin.length !== 17) return { error: ERR_INVALID_VIN };
    if (!this.isApprovedSigner(caller) && caller !== mockContract.oracle) return { error: ERR_NOT_AUTHORIZED };
    const transfer = mockContract.pendingTransfers.get(vin);
    if (!transfer) return { error: ERR_NFT_NOT_FOUND };
    if (transfer.signatures.includes(caller)) return { error: ERR_INVALID_SIGNATURE };
    const newSignatures = [...transfer.signatures, caller];
    mockContract.pendingTransfers.set(vin, { ...transfer, signatures: newSignatures });
    return { value: true };
  },

  finalizeTransfer(caller: string, vin: string) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (vin.length !== 17) return { error: ERR_INVALID_VIN };
    const transfer = mockContract.pendingTransfers.get(vin);
    if (!transfer) return { error: ERR_NFT_NOT_FOUND };
    if (BigInt(transfer.signatures.length) < mockContract.minSignatures) return { error: ERR_INVALID_SIGNATURE };
    const nft = mockVehicleNFT.vehicleNfts.get(vin);
    if (!nft) return { error: ERR_NFT_NOT_FOUND };
    mockContract.transferHistory.set(`${vin}-${mockContract.minSignatures + 1n}`, {
      oldOwner: nft.owner,
      newOwner: transfer.newOwner,
      timestamp: 100n,
    });
    mockContract.pendingTransfers.delete(vin);
    return { value: true };
  },
};

describe("CarTrace Ownership Transfer Contract", () => {
  beforeEach(() => {
    mockContract.admin = "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM";
    mockContract.paused = false;
    mockContract.oracle = "SP000000000000000000002Q6VF78";
    mockContract.minSignatures = 2n;
    mockContract.approvedSigners = new Map();
    mockContract.pendingTransfers = new Map();
    mockContract.transferHistory = new Map();
    mockVehicleNFT.vehicleNfts = new Map();
  });

  it("should initiate transfer by owner", () => {
    mockVehicleNFT.vehicleNfts.set("1HGCM82633A123456", {
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
    });
    const result = mockOwnershipTransfer.initiateTransfer("ST2CY5...", "1HGCM82633A123456", "ST3NB...");
    expect(result).toEqual({ value: true });
    expect(mockContract.pendingTransfers.get("1HGCM82633A123456")).toEqual({
      newOwner: "ST3NB...",
      signatures: ["ST2CY5..."],
      initiatedAt: 100n,
    });
  });

  it("should prevent non-owner from initiating transfer", () => {
    mockVehicleNFT.vehicleNfts.set("1HGCM82633A123456", {
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
    });
    const result = mockOwnershipTransfer.initiateTransfer("ST3NB...", "1HGCM82633A123456", "ST4RE...");
    expect(result).toEqual({ error: ERR_NOT_AUTHORIZED });
  });

  it("should allow signer to sign transfer", () => {
    mockVehicleNFT.vehicleNfts.set("1HGCM82633A123456", {
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
    });
    mockOwnershipTransfer.addSigner(mockContract.admin, "ST4RE...");
    mockOwnershipTransfer.initiateTransfer("ST2CY5...", "1HGCM82633A123456", "ST3NB...");
    const result = mockOwnershipTransfer.signTransfer("ST4RE...", "1HGCM82633A123456");
    expect(result).toEqual({ value: true });
    expect(mockContract.pendingTransfers.get("1HGCM82633A123456")?.signatures).toContain("ST4RE...");
  });

  it("should finalize transfer with enough signatures", () => {
    mockVehicleNFT.vehicleNfts.set("1HGCM82633A123456", {
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
    });
    mockOwnershipTransfer.addSigner(mockContract.admin, "ST4RE...");
    mockOwnershipTransfer.initiateTransfer("ST2CY5...", "1HGCM82633A123456", "ST3NB...");
    mockOwnershipTransfer.signTransfer("ST4RE...", "1HGCM82633A123456");
    const result = mockOwnershipTransfer.finalizeTransfer("ST3NB...", "1HGCM82633A123456");
    expect(result).toEqual({ value: true });
    expect(mockContract.transferHistory.get("1HGCM82633A123456-3")).toEqual({
      oldOwner: "ST2CY5...",
      newOwner: "ST3NB...",
      timestamp: 100n,
    });
  });

  it("should prevent finalizing without enough signatures", () => {
    mockVehicleNFT.vehicleNfts.set("1HGCM82633A123456", {
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
    });
    mockOwnershipTransfer.initiateTransfer("ST2CY5...", "1HGCM82633A123456", "ST3NB...");
    const result = mockOwnershipTransfer.finalizeTransfer("ST3NB...", "1HGCM82633A123456");
    expect(result).toEqual({ error: ERR_INVALID_SIGNATURE });
  });

  it("should prevent transfers when paused", () => {
    mockOwnershipTransfer.setPaused(mockContract.admin, true);
    const result = mockOwnershipTransfer.initiateTransfer("ST2CY5...", "1HGCM82633A123456", "ST3NB...");
    expect(result).toEqual({ error: ERR_PAUSED });
  });
});