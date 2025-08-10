import { describe, it, expect, beforeEach } from "vitest";

interface QueryAccess {
  admin: string;
  paused: boolean;
  tokenContract: string;
  premiumAccessFee: bigint;
  publicAccessLimit: bigint;
  approvedQueriers: Map<string, boolean>;
  queryCounts: Map<string, bigint>;
  queryLogs: Map<string, { requester: string; timestamp: bigint; premium: boolean }>;
}

const mockContract: QueryAccess = {
  admin: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
  paused: false,
  tokenContract: "SP000000000000000000002Q6VF78",
  premiumAccessFee: 1000n,
  publicAccessLimit: 5n,
  approvedQueriers: new Map(),
  queryCounts: new Map(),
  queryLogs: new Map(),
};

const ERR_NOT_AUTHORIZED = 400;
const ERR_NFT_NOT_FOUND = 401;
const ERR_INVALID_VIN = 402;
const ERR_PAUSED = 403;
const ERR_ZERO_ADDRESS = 404;
const ERR_INVALID_REQUEST = 406;

// Mock vehicle-nft contract
const mockVehicleNFT = {
  vehicleNfts: new Map<string, { owner: string; make: string; model: string; year: bigint; manufactureDate: bigint; tokenId: bigint }>(),
  getVehicle(vin: string) {
    const nft = this.vehicleNfts.get(vin);
    return nft ? { value: nft } : { error: ERR_NFT_NOT_FOUND };
  },
};

// Mock token contract
const mockToken = {
  transfer() {
    return { value: true };
  },
};

const mockQueryAccess = {
  isAdmin(caller: string) {
    return caller === mockContract.admin;
  },

  isApprovedQuerier(querier: string) {
    return mockContract.approvedQueriers.get(querier) || false;
  },

  setPaused(caller: string, pause: boolean) {
    if (!this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    mockContract.paused = pause;
    return { value: pause };
  },

  addQuerier(caller: string, querier: string) {
    if (!this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    if (querier === "SP000000000000000000002Q6VF78") return { error: ERR_ZERO_ADDRESS };
    mockContract.approvedQueriers.set(querier, true);
    return { value: true };
  },

  queryPublic(caller: string, vin: string) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (vin.length !== 17) return { error: ERR_INVALID_VIN };
    const key = `${caller}-${100n}`; // Mock block height
    const count = mockContract.queryCounts.get(key) || 0n;
    if (count >= mockContract.publicAccessLimit) return { error: ERR_INVALID_REQUEST };
    const vehicleResult = mockVehicleNFT.getVehicle(vin);
    if ("error" in vehicleResult) return vehicleResult;
    mockContract.queryCounts.set(key, count + 1n);
    mockContract.queryLogs.set(`${vin}-${count + 1n}`, { requester: caller, timestamp: 100n, premium: false });
    return vehicleResult;
  },

  queryPremium(caller: string, vin: string) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (vin.length !== 17) return { error: ERR_INVALID_VIN };
    if (!this.isApprovedQuerier(caller) && !this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    const tokenResult = mockToken.transfer();
    if ("error" in tokenResult) return tokenResult;
    const vehicleResult = mockVehicleNFT.getVehicle(vin);
    if ("error" in vehicleResult) return vehicleResult;
    const count = mockContract.queryCounts.get(`${caller}-${100n}`) || 0n;
    mockContract.queryLogs.set(`${vin}-${count + 1n}`, { requester: caller, timestamp: 100n, premium: true });
    return vehicleResult;
  },
};

describe("CarTrace Query Access Contract", () => {
  beforeEach(() => {
    mockContract.admin = "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM";
    mockContract.paused = false;
    mockContract.tokenContract = "SP000000000000000000002Q6VF78";
    mockContract.premiumAccessFee = 1000n;
    mockContract.publicAccessLimit = 5n;
    mockContract.approvedQueriers = new Map();
    mockContract.queryCounts = new Map();
    mockContract.queryLogs = new Map();
    mockVehicleNFT.vehicleNfts = new Map();
  });

  it("should allow public query within limit", () => {
    mockVehicleNFT.vehicleNfts.set("1HGCM82633A123456", {
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
      manufactureDate: 1577836800n,
      tokenId: 1n,
    });
    const result = mockQueryAccess.queryPublic("ST3NB...", "1HGCM82633A123456");
    if ("value" in result) {
      expect(result.value).toEqual({
        owner: "ST2CY5...",
        make: "Toyota",
        model: "Camry",
        year: 2020n,
        manufactureDate: 1577836800n,
        tokenId: 1n,
      });
      expect(mockContract.queryLogs.get("1HGCM82633A123456-1")).toEqual({
        requester: "ST3NB...",
        timestamp: 100n,
        premium: false,
      });
    } else {
      expect.fail("Expected value, got error");
    }
  });

  it("should prevent public query exceeding limit", () => {
    mockContract.queryCounts.set("ST3NB...-100", 5n);
    const result = mockQueryAccess.queryPublic("ST3NB...", "1HGCM82633A123456");
    expect(result).toEqual({ error: ERR_INVALID_REQUEST });
  });

  it("should allow premium query by approved querier", () => {
    mockVehicleNFT.vehicleNfts.set("1HGCM82633A123456", {
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
      manufactureDate: 1577836800n,
      tokenId: 1n,
    });
    mockQueryAccess.addQuerier(mockContract.admin, "ST3NB...");
    const result = mockQueryAccess.queryPremium("ST3NB...", "1HGCM82633A123456");
    if ("value" in result) {
      expect(result.value).toEqual({
        owner: "ST2CY5...",
        make: "Toyota",
        model: "Camry",
        year: 2020n,
        manufactureDate: 1577836800n,
        tokenId: 1n,
      });
      expect(mockContract.queryLogs.get("1HGCM82633A123456-1")?.premium).toBe(true);
    } else {
      expect.fail("Expected value, got error");
    }
  });

  it("should prevent premium query by unauthorized user", () => {
    const result = mockQueryAccess.queryPremium("ST3NB...", "1HGCM82633A123456");
    expect(result).toEqual({ error: ERR_NOT_AUTHORIZED });
  });

  it("should prevent queries when paused", () => {
    mockQueryAccess.setPaused(mockContract.admin, true);
    const result = mockQueryAccess.queryPublic("ST3NB...", "1HGCM82633A123456");
    expect(result).toEqual({ error: ERR_PAUSED });
  });

  it("should get query log", () => {
    mockVehicleNFT.vehicleNfts.set("1HGCM82633A123456", {
      owner: "ST2CY5...",
      make: "Toyota",
      model: "Camry",
      year: 2020n,
      manufactureDate: 1577836800n,
      tokenId: 1n,
    });
    mockQueryAccess.queryPublic("ST3NB...", "1HGCM82633A123456");
    const result = mockContract.queryLogs.get("1HGCM82633A123456-1");
    expect(result).toEqual({ requester: "ST3NB...", timestamp: 100n, premium: false });
  });
});