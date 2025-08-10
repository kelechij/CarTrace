import { describe, it, expect, beforeEach } from "vitest";

interface VehicleNFT {
  admin: string;
  paused: boolean;
  totalNfts: bigint;
  oracle: string;
  vehicleNfts: Map<string, { owner: string; make: string; model: string; year: bigint; manufactureDate: bigint; tokenId: bigint }>;
  approvedMinters: Map<string, boolean>;
}

const mockContract: VehicleNFT = {
  admin: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
  paused: false,
  totalNfts: 0n,
  oracle: "SP000000000000000000002Q6VF78",
  vehicleNfts: new Map(),
  approvedMinters: new Map(),
};

const ERR_NOT_AUTHORIZED = 100;
const ERR_VIN_EXISTS = 101;
const ERR_INVALID_VIN = 102;
const ERR_PAUSED = 103;
const ERR_ZERO_ADDRESS = 104;
const ERR_INVALID_METADATA = 105;
const ERR_NFT_NOT_FOUND = 106;

const mockVehicleNFT = {
  isAdmin(caller: string) {
    return caller === mockContract.admin;
  },

  isApprovedMinter(minter: string) {
    return mockContract.approvedMinters.get(minter) || false;
  },

  setPaused(caller: string, pause: boolean) {
    if (!this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    mockContract.paused = pause;
    return { value: pause };
  },

  addMinter(caller: string, minter: string) {
    if (!this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    if (minter === "SP000000000000000000002Q6VF78") return { error: ERR_ZERO_ADDRESS };
    mockContract.approvedMinters.set(minter, true);
    return { value: true };
  },

  mintVehicle(
    caller: string,
    vin: string,
    owner: string,
    make: string,
    model: string,
    year: bigint,
    manufactureDate: bigint
  ) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (!this.isAdmin(caller) && !this.isApprovedMinter(caller)) return { error: ERR_NOT_AUTHORIZED };
    if (vin.length !== 17) return { error: ERR_INVALID_VIN };
    if (mockContract.vehicleNfts.has(vin)) return { error: ERR_VIN_EXISTS };
    if (owner === "SP000000000000000000002Q6VF78") return { error: ERR_ZERO_ADDRESS };
    if (make.length === 0 || model.length === 0) return { error: ERR_INVALID_METADATA };
    const tokenId = mockContract.totalNfts + 1n;
    mockContract.vehicleNfts.set(vin, { owner, make, model, year, manufactureDate, tokenId });
    mockContract.totalNfts = tokenId;
    return { value: tokenId };
  },

  updateMetadata(caller: string, vin: string, make: string, model: string, year: bigint) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (!this.isAdmin(caller) && caller !== mockContract.oracle) return { error: ERR_NOT_AUTHORIZED };
    const nft = mockContract.vehicleNfts.get(vin);
    if (!nft) return { error: ERR_NFT_NOT_FOUND };
    if (make.length === 0 || model.length === 0) return { error: ERR_INVALID_METADATA };
    mockContract.vehicleNfts.set(vin, { ...nft, make, model, year });
    return { value: true };
  },

  getVehicle(vin: string) {
    const nft = mockContract.vehicleNfts.get(vin);
    return nft ? { value: nft } : { error: ERR_NFT_NOT_FOUND };
  },
};

describe("CarTrace Vehicle NFT Contract", () => {
  beforeEach(() => {
    mockContract.admin = "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM";
    mockContract.paused = false;
    mockContract.totalNfts = 0n;
    mockContract.oracle = "SP000000000000000000002Q6VF78";
    mockContract.vehicleNfts = new Map();
    mockContract.approvedMinters = new Map();
  });

  it("should mint vehicle NFT by admin", () => {
    const result = mockVehicleNFT.mintVehicle(
      mockContract.admin,
      "1HGCM82633A123456",
      "ST2CY5...",
      "Toyota",
      "Camry",
      2020n,
      1577836800n
    );
    expect(result).toEqual({ value: 1n });
    expect(mockContract.vehicleNfts.get("1HGCM82633A123456")).toEqual({
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
      manufactureDate: 1577836800n,
      tokenId: 1n,
    });
  });

  it("should prevent minting with existing VIN", () => {
    mockVehicleNFT.mintVehicle(mockContract.admin, "1HGCM82633A123456", "ST2CY5...", "Toyota", "Camry", 2020n, 1577836800n);
    const result = mockVehicleNFT.mintVehicle(
      mockContract.admin,
      "1HGCM82633A123456",
      "ST3NB...",
      "Honda",
      "Accord",
      2021n,
      1577836800n
    );
    expect(result).toEqual({ error: ERR_VIN_EXISTS });
  });

  it("should prevent minting with invalid VIN", () => {
    const result = mockVehicleNFT.mintVehicle(
      mockContract.admin,
      "INVALID_VIN",
      "ST2CY5...",
      "Toyota",
      "Camry",
      2020n,
      1577836800n
    );
    expect(result).toEqual({ error: ERR_INVALID_VIN });
  });

  it("should allow approved minter to mint", () => {
    mockVehicleNFT.addMinter(mockContract.admin, "ST3NB...");
    const result = mockVehicleNFT.mintVehicle(
      "ST3NB...",
      "1HGCM82633A123456",
      "ST2CY5...",
      "Toyota",
      "Camry",
      2020n,
      1577836800n
    );
    expect(result).toEqual({ value: 1n });
  });

  it("should update metadata by oracle", () => {
    mockVehicleNFT.mintVehicle(mockContract.admin, "1HGCM82633A123456", "ST2CY5...", "Toyota", "Camry", 2020n, 1577836800n);
    const result = mockVehicleNFT.updateMetadata(mockContract.oracle, "1HGCM82633A123456", "Honda", "Civic", 2021n);
    expect(result).toEqual({ value: true });
    expect(mockContract.vehicleNfts.get("1HGCM82633A123456")?.make).toBe("Honda");
  });

  it("should prevent updates when paused", () => {
    mockVehicleNFT.setPaused(mockContract.admin, true);
    const result = mockVehicleNFT.updateMetadata(mockContract.oracle, "1HGCM82633A123456", "Honda", "Civic", 2021n);
    expect(result).toEqual({ error: ERR_PAUSED });
  });

  it("should get vehicle details", () => {
    mockVehicleNFT.mintVehicle(mockContract.admin, "1HGCM82633A123456", "ST2CY5...", "Toyota", "Camry", 2020n, 1577836800n);
    const result = mockVehicleNFT.getVehicle("1HGCM82633A123456");
    expect(result.value).toEqual({
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
      manufactureDate: 1577836800n,
      tokenId: 1n,
    });
  });
});