import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerUser } from "./helpers";

describe("authentication", () => {
  it("registers, returns the current user, and logs out", async () => {
    const { agent, email, name } = await registerUser("Grace Hopper");
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(email);
    expect(me.body.data.name).toBe(name);
    expect(me.body.data.passwordHash).toBeUndefined();

    const logout = await agent.post("/api/auth/logout");
    expect(logout.status).toBe(200);
    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
  });

  it("rejects duplicate emails and invalid credentials", async () => {
    const { email, password } = await registerUser();
    const duplicate = await request(app).post("/api/auth/register").send({
      name: "Other Person",
      email,
      password: "password123",
    });
    expect(duplicate.status).toBe(409);

    const invalid = await request(app).post("/api/auth/login").send({
      email,
      password: "wrong-password",
    });
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.message).toBe("Invalid email or password.");

    const missing = await request(app).post("/api/auth/login").send({
      email: "missing@example.com",
      password,
    });
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe("ACCOUNT_NOT_CREATED");
    expect(missing.body.error.message).toBe("Account not created.");

    const login = await request(app).post("/api/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    expect(login.headers["set-cookie"]?.[0]).toContain("HttpOnly");
  });

  it("protects private endpoints and rejects weak registration input", async () => {
    const stats = await request(app).get("/api/dashboard/stats");
    expect(stats.status).toBe(401);

    const weak = await request(app).post("/api/auth/register").send({
      name: "A",
      email: "not-an-email",
      password: "short",
    });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe("VALIDATION_ERROR");
  });
});
