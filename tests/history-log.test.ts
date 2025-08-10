import { describe, it, expect, beforeEach } from "vitest";

interface HistoryLog {
  admin: string;
  paused: boolean;
  oracle: string;
  eventCounter: bigint;
  approvedReporters: Map<string, boolean>;
  eventLogs: Map<string, { eventType: bigint; timestamp: bigint; reporter: string; data: string; verified: boolean }>;
}

const mockContract: HistoryLog = {
  admin: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
  paused: false,
  oracle: "SP000000000000000000002Q6VF78",
  eventCounter: 0n,
  approvedReporters: new Map(),
  eventLogs: new Map(),
};

const ERR_NOT_AUTHORIZED = 200;
const ERR_NFT_NOT_FOUND = 201;
const ERR_INVALID_VIN = 202;
const ERR_PAUSED = 203;
const ERR_INVALID_EVENT = 204;
const ERR_ZERO_ADDRESS = 205;

const EVENT_ODOMETER = 1n;
const EVENT_REPAIR = 2n;
const EVENT_ACCIDENT = 3n;

const mockHistoryLog = {
  isAdmin(caller: string) {
    return caller === mockContract.admin;
  },

  isApprovedReporter(reporter: string) {
    return mockContract.approvedReporters.get(reporter) || false;
  },

  setPaused(caller: string, pause: boolean) {
    if (!this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    mockContract.paused = pause;
    return { value: pause };
  },

  addReporter(caller: string, reporter: string) {
    if (!this.isAdmin(caller)) return { error: ERR_NOT_AUTHORIZED };
    if (reporter === "SP000000000000000000002Q6VF78") return { error: ERR_ZERO_ADDRESS };
    mockContract.approvedReporters.set(reporter, true);
    return { value: true };
  },

  logEvent(caller: string, vin: string, eventType: bigint, data: string) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (vin.length !== 17) return { error: ERR_INVALID_VIN };
    if (![EVENT_ODOMETER, EVENT_REPAIR, EVENT_ACCIDENT].includes(eventType) || data.length === 0) {
      return { error: ERR_INVALID_EVENT };
    }
    if (!this.isApprovedReporter(caller) && caller !== mockContract.oracle) return { error: ERR_NOT_AUTHORIZED };
    const eventId = mockContract.eventCounter + 1n;
    mockContract.eventLogs.set(`${vin}-${eventId}`, {
      eventType,
      timestamp: 100n, // Mock block height
      reporter: caller,
      data,
      verified: caller === mockContract.oracle,
    });
    mockContract.eventCounter = eventId;
    return { value: eventId };
  },

  verifyEvent(caller: string, vin: string, eventId: bigint) {
    if (mockContract.paused) return { error: ERR_PAUSED };
    if (caller !== mockContract.oracle) return { error: ERR_NOT_AUTHORIZED };
    if (vin.length !== 17) return { error: ERR_INVALID_VIN };
    const key = `${vin}-${eventId}`;
    const event = mockContract.eventLogs.get(key);
    if (!event) return { error: ERR_NFT_NOT_FOUND };
    mockContract.eventLogs.set(key, { ...event, verified: true });
    return { value: true };
  },

  getEvent(vin: string, eventId: bigint) {
    const event = mockContract.eventLogs.get(`${vin}-${eventId}`);
    return event ? { value: event } : { error: ERR_NFT_NOT_FOUND };
  },
};

describe("CarTrace History Log Contract", () => {
  beforeEach(() => {
    mockContract.admin = "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM";
    mockContract.paused = false;
    mockContract.oracle = "SP000000000000000000002Q6VF78";
    mockContract.eventCounter = 0n;
    mockContract.approvedReporters = new Map();
    mockContract.eventLogs = new Map();
  });

  it("should log event by approved reporter", () => {
    mockHistoryLog.addReporter(mockContract.admin, "ST3NB...");
    const result = mockHistoryLog.logEvent("ST3NB...", "1HGCM82633A123456", EVENT_ODOMETER, "Mileage: 50000");
    expect(result).toEqual({ value: 1n });
    expect(mockContract.eventLogs.get("1HGCM82633A123456-1")).toEqual({
      eventType: EVENT_ODOMETER,
      timestamp: 100n,
      reporter: "ST3NB...",
      data: "Mileage: 50000",
      verified: false,
    });
  });

  it("should log event by oracle with verification", () => {
    const result = mockHistoryLog.logEvent(mockContract.oracle, "1HGCM82633A123456", EVENT_REPAIR, "Brake replacement");
    expect(result).toEqual({ value: 1n });
    expect(mockContract.eventLogs.get("1HGCM82633A123456-1")?.verified).toBe(true);
  });

  it("should prevent logging with invalid VIN", () => {
    mockHistoryLog.addReporter(mockContract.admin, "ST3NB...");
    const result = mockHistoryLog.logEvent("ST3NB...", "INVALID_VIN", EVENT_ODOMETER, "Mileage: 50000");
    expect(result).toEqual({ error: ERR_INVALID_VIN });
  });

  it("should verify event by oracle", () => {
    mockHistoryLog.addReporter(mockContract.admin, "ST3NB...");
    mockHistoryLog.logEvent("ST3NB...", "1HGCM82633A123456", EVENT_ODOMETER, "Mileage: 50000");
    const result = mockHistoryLog.verifyEvent(mockContract.oracle, "1HGCM82633A123456", 1n);
    expect(result).toEqual({ value: true });
    expect(mockContract.eventLogs.get("1HGCM82633A123456-1")?.verified).toBe(true);
  });

  it("should prevent logging when paused", () => {
    mockHistoryLog.setPaused(mockContract.admin, true);
    const result = mockHistoryLog.logEvent(mockContract.oracle, "1HGCM82633A123456", EVENT_REPAIR, "Brake replacement");
    expect(result).toEqual({ error: ERR_PAUSED });
  });

  it("should get event details", () => {
    mockHistoryLog.logEvent(mockContract.oracle, "1HGCM82633A123456", EVENT_ACCIDENT, "Minor collision");
    const result = mockHistoryLog.getEvent("1HGCM82633A123456", 1n);
    expect(result.value).toEqual({
      eventType: EVENT_ACCIDENT,
      timestamp: 100n,
      reporter: mockContract.oracle,
      data: "Minor collision",
      verified: true,
    });
  });
});