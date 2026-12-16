export function connectionProblem(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (/maxClients|room.*full|maximum.*clients/i.test(message))
    return "방 인원이 가득 찼습니다. 방장이 최대 인원을 늘리거나 빈자리가 생긴 뒤 다시 입장해 주세요.";
  if (/room.*not found|not found.*room|room.*disposed/i.test(message))
    return "방을 찾을 수 없습니다. 방이 종료되었거나 코드가 변경되었습니다. 새 초대 코드를 확인해 주세요.";
  if (/room.*locked/i.test(message))
    return "지금은 입장할 수 없는 방입니다. 게임이 진행 중이거나 입장이 마감되었습니다. 방장에게 방 상태를 확인해 주세요.";
  if (
    /ECONNREFUSED|Failed to fetch|NetworkError|WebSocket.*error/i.test(message)
  )
    return "네트워크 오류: 게임 서버에 연결하지 못했습니다. 인터넷 연결과 서버 실행 상태를 확인해 주세요.";
  if (error instanceof TypeError)
    return "네트워크 오류: 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.";
  if (error instanceof Error && error.message) return error.message;
  return "연결 오류: 방에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

export async function checkRoomResponse(response: Response): Promise<void> {
  if (response.ok) return;
  if (response.status >= 500)
    throw new Error(
      `서버 오류 (${response.status}): 서버가 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.`,
    );
  if (response.status === 404)
    throw new Error(
      "방을 찾을 수 없습니다. 입장 코드가 잘못되었거나 방이 종료되었습니다. 코드를 확인해 주세요.",
    );
  if (response.status === 429)
    throw new Error("요청이 너무 많습니다. 잠시 기다린 뒤 다시 시도해 주세요.");
  const body = (await response.json().catch(() => null)) as {
    error?: unknown;
  } | null;
  throw new Error(
    typeof body?.error === "string"
      ? body.error
      : `입장 요청이 거절되었습니다 (${response.status}). 방 코드와 참여 가능 상태를 확인해 주세요.`,
  );
}
