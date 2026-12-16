import { describe, expect, it } from "vitest";
import {
  checkRoomResponse,
  connectionProblem,
} from "../../src/network/problems";

describe("connection notifications", () => {
  it("distinguishes network failures from server failures", () => {
    expect(connectionProblem(new TypeError("Failed to fetch"))).toContain(
      "네트워크 오류",
    );
    expect(connectionProblem(new Error("방 인원이 가득 찼습니다."))).toBe(
      "방 인원이 가득 찼습니다.",
    );
  });
  it("reports missing rooms, rate limits and server errors separately", async () => {
    await expect(
      checkRoomResponse(new Response(null, { status: 404 })),
    ).rejects.toThrow("방을 찾을 수 없습니다");
    await expect(
      checkRoomResponse(new Response(null, { status: 429 })),
    ).rejects.toThrow("요청이 너무 많습니다");
    await expect(
      checkRoomResponse(new Response(null, { status: 503 })),
    ).rejects.toThrow("서버 오류 (503)");
    await expect(
      checkRoomResponse(
        Response.json({ error: "진행 중인 방입니다." }, { status: 409 }),
      ),
    ).rejects.toThrow("진행 중인 방입니다.");
  });
});
