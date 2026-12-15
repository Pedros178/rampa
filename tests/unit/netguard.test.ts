import { describe, expect, it } from "vitest";
import { isPrivateAddress, NetGuard, normalizeUrl, UrlRejectedError } from "../../server/src/lib/netguard";

describe("isPrivateAddress", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"])(
    "blocks %s",
    (ip) => expect(isPrivateAddress(ip)).toBe(true),
  );

  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])("allows %s", (ip) => expect(isPrivateAddress(ip)).toBe(false));
});

describe("normalizeUrl", () => {
  it("adds https and drops the hash", () => {
    expect(normalizeUrl("example.com/page#top").href).toBe("https://example.com/page");
  });

  it("keeps an explicit http scheme", () => {
    expect(normalizeUrl("http://example.com").protocol).toBe("http:");
  });

  it.each([
    ["ftp://example.com", "protocol"],
    ["https://user:pass@example.com", "credentials"],
    ["https://intranet/", "invalid"],
    ["", "invalid"],
  ])("rejects %s (%s)", (input, code) => {
    let caught: unknown;
    try {
      normalizeUrl(input);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(UrlRejectedError);
    expect((caught as UrlRejectedError).code).toBe(code);
  });
});

describe("NetGuard", () => {
  const resolver = async (host: string) => (host === "evil.example" ? ["10.0.0.5"] : host === "mixed.example" ? ["8.8.8.8", "192.168.0.2"] : ["93.184.216.34"]);

  it("allows public hosts and data URLs", async () => {
    const guard = new NetGuard({ resolver });
    expect(await guard.isAllowedUrl("https://example.com/")).toBe(true);
    expect(await guard.isAllowedUrl("data:image/png;base64,AAAA")).toBe(true);
  });

  it("blocks hosts that resolve to private addresses (DNS rebinding included)", async () => {
    const guard = new NetGuard({ resolver });
    expect(await guard.isAllowedUrl("https://evil.example/")).toBe(false);
    expect(await guard.isAllowedUrl("https://mixed.example/")).toBe(false);
  });

  it("blocks literal private IPs, localhost names and odd schemes", async () => {
    const guard = new NetGuard({ resolver });
    for (const url of ["http://127.0.0.1:3000/", "http://[::1]/", "http://169.254.169.254/latest/meta-data", "http://localhost/", "http://db.internal/", "file:///etc/passwd", "ws://example.com"]) {
      expect(await guard.isAllowedUrl(url), url).toBe(false);
    }
  });

  it("allows loopback only on the demo port", async () => {
    const guard = new NetGuard({ resolver, allowLoopbackPort: 3000 });
    expect(await guard.isAllowedUrl("http://127.0.0.1:3000/demo/")).toBe(true);
    expect(await guard.isAllowedUrl("http://127.0.0.1:5432/")).toBe(false);
    expect(await guard.isAllowedUrl("http://localhost:3000/demo/")).toBe(true);
  });

  it("fails closed when DNS fails", async () => {
    const guard = new NetGuard({
      resolver: async () => {
        throw new Error("ENOTFOUND");
      },
    });
    expect(await guard.isAllowedUrl("https://nowhere.example/")).toBe(false);
  });
});
