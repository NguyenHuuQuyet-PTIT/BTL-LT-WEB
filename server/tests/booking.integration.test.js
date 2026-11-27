import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../app.js";
import { Booking } from "../models/Booking.js";
import { User } from "../models/User.js";
import { Court } from "../models/Court.js";
import { savePublishedCourts } from "../lib/alobo-database.js";

test(
  "owner permissions, atomic booking, cancellation and statistics",
  { timeout: 180000 },
  async () => {
    process.env.JWT_SECRET =
      "test-only-secret-that-is-longer-than-32-characters";
    process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
    const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    try {
      await mongoose.connect(mongo.getUri());
      await Promise.all([User.init(), Booking.init()]);
      const app = createApp();
      const owner = request.agent(app);
      const otherOwner = request.agent(app);
      const first = request.agent(app);
      const second = request.agent(app);
      const register = async (agent, email, role) =>
        agent
          .post("/api/auth/register")
          .send({
            name: "Người kiểm thử",
            email,
            password: "password123",
            role,
          });
      assert.equal(
        (await register(owner, "owner@example.test", "owner")).status,
        201,
      );
      assert.equal(
        (await register(otherOwner, "other@example.test", "owner")).status,
        201,
      );
      assert.equal(
        (await register(first, "first@example.test", "customer")).status,
        201,
      );
      assert.equal(
        (await register(second, "second@example.test", "customer")).status,
        201,
      );

      const input = {
        name: "Sân kiểm thử",
        sport: "Cầu lông",
        city: "Hà Nội",
        district: "Cầu Giấy",
        address: "1 Đường thử",
        pricePerHour: 120000,
        openMinute: 360,
        closeMinute: 1320,
      };
      assert.equal((await first.post("/api/courts").send(input)).status, 403);
      const created = await owner.post("/api/courts").send(input);
      assert.equal(created.status, 201);
      const courtId = created.body.court._id;
      process.env.MONGODB_URI = mongo.getUri();
      const { default: serverless } = await import("../../api/index.js");
      const routed = await request(serverless)
        .get("/api/index")
        .query({ route: "courts", q: "kiểm thử" });
      assert.equal(routed.status, 200);
      assert.equal(routed.body.total, 1);
      assert.equal(
        (await otherOwner.put(`/api/courts/${courtId}`).send(input)).status,
        404,
      );

      const externalCourt = await Court.create({
        name: "Sân công khai từ nguồn ngoài",
        sport: "Cầu lông",
        city: "Hà Nội",
        address: "Địa chỉ được công bố",
        source: {
          provider: "alobo",
          referenceUrl: "https://www.alobo.vn/",
          bookingUrl: "https://datlich.alobo.vn/",
          key: "test-external",
        },
      });
      const detail = await request(app).get(`/api/courts/${externalCourt._id}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.body.court.source.provider, "alobo");
      assert.equal(detail.body.court.pricePerHour, null);
      assert.equal(
        (await request(app).get(`/api/courts/${externalCourt._id}/availability`).query({ date: "2035-06-02" })).status,
        409,
      );
      assert.equal(
        (await first.post("/api/bookings").send({ courtId: externalCourt._id, date: "2035-06-02", starts: [360] })).status,
        409,
      );
      assert.equal(await Booking.countDocuments({ court: externalCourt._id }), 0);
      const imported = [{
        name: "Sân nhập để kiểm tra",
        sport: "Cầu lông",
        city: "Hà Nội",
        address: "Địa chỉ đã công bố",
        source: { provider: "alobo", key: "idempotency-test", referenceUrl: "https://www.alobo.vn/", bookingUrl: "https://datlich.alobo.vn/" },
      }];
      assert.deepEqual(await savePublishedCourts(imported), { added: 1, updated: 0 });
      assert.deepEqual(await savePublishedCourts(imported), { added: 0, updated: 1 });
      assert.equal(await Court.countDocuments({ "source.key": "idempotency-test" }), 1);
      assert.equal(await Court.countDocuments({ _id: courtId, owner: created.body.court.owner }), 1);
      assert.equal(
        (
          await owner
            .put(`/api/courts/${courtId}`)
            .send({ ...input, imageUrl: "/images/court-badminton.png" })
        ).status,
        200,
      );

      const date = "2035-06-02";
      assert.equal(
        (
          await second
            .post("/api/bookings")
            .send({ courtId, date, starts: [390] })
        ).status,
        201,
      );
      assert.equal(
        (
          await first
            .post("/api/bookings")
            .send({ courtId, date, starts: [360, 390] })
        ).status,
        409,
      );
      const availability = await request(app)
        .get(`/api/courts/${courtId}/availability`)
        .query({ date });
      assert.equal(
        availability.body.slots.find((slot) => slot.startMinute === 360)
          .available,
        true,
      );
      assert.equal(
        availability.body.slots.find((slot) => slot.startMinute === 390)
          .available,
        false,
      );

      const concurrent = await Promise.all([
        first.post("/api/bookings").send({ courtId, date, starts: [420] }),
        second.post("/api/bookings").send({ courtId, date, starts: [420] }),
      ]);
      assert.deepEqual(
        concurrent.map((response) => response.status).sort(),
        [201, 409],
      );
      const winner = concurrent[0].status === 201 ? first : second;
      const loser = concurrent[0].status === 201 ? second : first;
      const winnerId = concurrent.find((response) => response.status === 201)
        .body.bookings[0]._id;
      assert.equal(
        (await loser.patch(`/api/bookings/${winnerId}/cancel`)).status,
        404,
      );
      assert.equal(
        (await winner.patch(`/api/bookings/${winnerId}/cancel`)).status,
        200,
      );
      assert.equal(
        (
          await loser
            .post("/api/bookings")
            .send({ courtId, date, starts: [420] })
        ).status,
        201,
      );

      const stats = await owner.get("/api/owner/stats");
      assert.equal(stats.body.totalBookings, 2);
      assert.equal(stats.body.estimatedRevenue, 120000);
      const otherStats = await otherOwner.get("/api/owner/stats");
      assert.equal(otherStats.body.totalBookings, 0);
      assert.equal((await first.get("/api/owner/stats")).status, 403);
    } finally {
      await mongoose.disconnect();
      await mongo.stop();
    }
  },
);
