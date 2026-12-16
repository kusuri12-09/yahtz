import {
  canRoll,
  holdDie,
  holdAllDice,
  newGame,
  recordScore,
  sortRack,
  totals,
} from "../shared/game";
import type { DieValue, GameState } from "../shared/game";
import { MAX_PLAYERS, RANDOM_NICKNAMES } from "../shared/protocol";
import type { Command, Player, RoomSnapshot } from "../shared/protocol";
import { newSpecialState, playerTotal } from "../shared/specialRules";
import { SpecialRound } from "./specialRound";

const positions = () =>
  Array.from({ length: 5 }, (_, i) => ({
    x: 0.25 + (i % 2) * 0.5,
    y: 0.2 + Math.floor(i / 2) * 0.28,
  }));
const AUTO_SCORE_DELAY_MS = 2000;
export class Match {
  readonly state: RoomSnapshot;
  private special!: SpecialRound;
  private timeoutRollTurnId: number | null = null;
  private readonly requests = new Map<string, Set<string>>();
  constructor(
    code: string,
    randomDie: () => DieValue,
    duration = 1850,
    private readonly turnMs = 90_000,
    random: () => number = Math.random,
  ) {
    const game = newGame();
    this.state = {
      code,
      phase: "waiting",
      hostId: "",
      settings: {
        turnSeconds: 90,
        maxPlayers: MAX_PLAYERS,
        specialRules: false,
        specialChance: 1,
      },
      special: newSpecialState(),
      players: [],
      activeId: "",
      turnId: 0,
      rollId: 0,
      dice: game.dice,
      held: game.held,
      rackSlots: game.rackSlots,
      rolls: 0,
      positions: positions(),
      roll: null,
      deadline: 0,
      turnAdvanceAt: 0,
      serverTime: 0,
      ranking: [],
    };
    this.special = new SpecialRound(this.state, randomDie, random, duration);
  }
  join(id: string, nickname: string, random: number): void {
    if (
      this.state.phase !== "waiting" ||
      this.state.players.length >= this.state.settings.maxPlayers
    )
      throw new Error("입장할 수 없는 방입니다.");
    const seat = this.state.players.length;
    const name =
      nickname ||
      RANDOM_NICKNAMES[Math.floor(random * RANDOM_NICKNAMES.length)] ||
      "행운의고래";
    this.state.players.push({
      id,
      nickname: name,
      seat,
      connected: true,
      ready: false,
      forfeited: false,
      scores: newGame().scores,
      lastCategory: -1,
      adjustment: 0,
    });
    this.host();
  }
  private player(id: string): Player {
    const player = this.state.players.find((value) => value.id === id);
    if (!player) throw new Error("방에 참여하지 않은 사용자입니다.");
    return player;
  }
  private game(): GameState {
    return {
      dice: this.state.dice,
      held: this.state.held,
      rackSlots: this.state.rackSlots,
      rolls: this.state.rolls,
      scores: this.player(this.state.activeId).scores,
    };
  }
  private apply(game: GameState): void {
    this.state.dice = game.dice;
    this.state.held = game.held;
    this.state.rackSlots = game.rackSlots;
    this.state.rolls = game.rolls;
    this.player(this.state.activeId).scores = game.scores;
  }
  private activePlayers(): Player[] {
    return this.state.players.filter((player) => !player.forfeited);
  }
  private host(): void {
    if (
      !this.state.players.some(
        (player) => player.id === this.state.hostId && player.connected,
      )
    )
      this.state.hostId =
        this.state.players.find(
          (player) => player.connected && !player.forfeited,
        )?.id ?? "";
    // Rotate rather than re-sort: the existing circular turn order is preserved.
    const hostIndex = this.state.players.findIndex(
      (player) => player.id === this.state.hostId,
    );
    if (hostIndex > 0)
      this.state.players = [
        ...this.state.players.slice(hostIndex),
        ...this.state.players.slice(0, hostIndex),
      ];
    this.state.players.forEach((player, index) => {
      player.seat = index;
    });
  }
  private finish(): void {
    this.state.phase = "finished";
    this.state.deadline = 0;
    const ordered = [...this.state.players].sort(
      (a, b) =>
        Number(a.forfeited) - Number(b.forfeited) ||
        playerTotal(b) - playerTotal(a),
    );
    let rank = 1;
    this.state.ranking = ordered.map((player, index) => {
      const previous = ordered[index - 1];
      const total = playerTotal(player);
      if (
        previous &&
        (previous.forfeited !== player.forfeited ||
          playerTotal(previous) !== total)
      )
        rank = index + 1;
      return { playerId: player.id, rank, total, forfeited: player.forfeited };
    });
  }
  private advance(now: number): void {
    this.state.turnAdvanceAt = 0;
    this.timeoutRollTurnId = null;
    this.special.completeRound();
    const active = this.activePlayers();
    if (
      active.length <= 1 ||
      active.every((player) => player.scores.every((value) => value !== null))
    ) {
      this.finish();
      return;
    }
    const current = this.state.players.findIndex(
      (player) => player.id === this.state.activeId,
    );
    for (let offset = 1; offset <= this.state.players.length; offset++) {
      const next =
        this.state.players[(current + offset) % this.state.players.length];
      if (
        !next ||
        next.forfeited ||
        next.scores.every((value) => value !== null)
      )
        continue;
      this.state.activeId = next.id;
      this.state.turnId++;
      this.state.deadline = now + this.turnDuration;
      this.state.dice = newGame().dice;
      this.state.held = newGame().held;
      this.state.rackSlots = newGame().rackSlots;
      this.state.rolls = 0;
      this.state.positions = positions();
      this.state.roll = null;
      this.special.beginTurn(now);
      break;
    }
  }
  command(id: string, command: Command, now: number): void {
    const player = this.player(id);
    if (!player.connected || (player.forfeited && command.type !== "nickname"))
      throw new Error("현재 조작할 수 없습니다.");
    const seen = this.requests.get(id) ?? new Set<string>();
    if (seen.has(command.requestId)) return;
    seen.add(command.requestId);
    if (seen.size > 256) {
      const first = seen.values().next().value;
      if (first) seen.delete(first);
    }
    this.requests.set(id, seen);
    if (command.type === "nickname") {
      player.nickname = command.nickname;
      return;
    }
    if (this.state.turnAdvanceAt)
      throw new Error("점수 기록 후 다음 차례를 기다려 주세요.");
    if (command.type === "settings" || command.type === "kick") {
      if (id !== this.state.hostId || this.state.phase !== "waiting")
        throw new Error("대기 중인 방장만 사용할 수 있습니다.");
      if (command.type === "settings") {
        if (command.settings.maxPlayers < this.state.players.length)
          throw new Error("현재 참가자 수보다 적게 설정할 수 없습니다.");
        this.state.settings = {
          ...command.settings,
          specialRules: command.settings.specialRules ?? false,
          specialChance: command.settings.specialChance ?? 1,
        };
        this.state.players.forEach((value) => {
          value.ready = false;
        });
      } else {
        if (command.playerId === id)
          throw new Error("자신은 내보낼 수 없습니다.");
        this.player(command.playerId);
        this.leave(command.playerId, now);
      }
      return;
    }
    if (command.type === "ready") {
      if (this.state.phase !== "waiting")
        throw new Error("대기 중에만 준비할 수 있습니다.");
      player.ready = command.ready;
      // Readiness never starts a match; only the host's explicit start command can.
      return;
    }
    if (command.type === "start") {
      if (
        id !== this.state.hostId ||
        this.state.phase !== "waiting" ||
        this.state.players.length < 2 ||
        !this.state.players.every((value) => value.connected && value.ready)
      )
        throw new Error("모두 준비한 후 시작할 수 있습니다.");
      this.state.phase = "playing";
      this.state.activeId = this.state.players[0]?.id ?? id;
      this.state.turnId++;
      this.state.deadline = now + this.turnDuration;
      this.special.beginTurn(now);
      return;
    }
    if (command.type === "rematch") {
      if (id !== this.state.hostId || this.state.phase !== "finished")
        throw new Error("방장만 재경기를 준비할 수 있습니다.");
      this.state.players = this.state.players.filter(
        (value) => value.connected,
      );
      this.state.players.forEach((value) => {
        value.ready = false;
        value.forfeited = false;
        value.scores = newGame().scores;
        value.lastCategory = -1;
        value.adjustment = 0;
      });
      this.state.phase = "waiting";
      this.host();
      this.state.activeId = "";
      this.state.roll = null;
      this.state.rolls = 0;
      this.state.held = newGame().held;
      this.state.rackSlots = newGame().rackSlots;
      this.state.ranking = [];
      this.state.deadline = 0;
      this.state.turnId++;
      this.state.special = newSpecialState();
      return;
    }
    if (
      this.state.phase !== "playing" ||
      command.turnId !== this.state.turnId ||
      command.rollId !== this.state.rollId ||
      now >=
        Math.max(
          this.state.deadline,
          this.state.special.turn.step !== "normal"
            ? this.state.special.turn.deadline
            : 0,
        ) ||
      (this.state.roll && now < this.state.roll.endsAt)
    )
      throw new Error("차례 또는 게임 상태가 변경됐습니다.");
    if (this.special.handle(id, command, now)) return;
    if (command.type === "roll") {
      this.special.roll(id, now);
      return;
    }
    if (id !== this.state.activeId || this.state.special.turn.step !== "normal")
      throw new Error("현재 차례의 참가자만 조작할 수 있습니다.");
    if (
      (command.type === "hold" || command.type === "move") &&
      this.special.locked(command.id)
    )
      throw new Error("스페셜 룰로 고정된 주사위는 변경할 수 없습니다.");
    const initialBorrow = this.state.special.turn.borrowed && !this.state.rolls;
    switch (command.type) {
      case "hold":
        this.apply(
          holdDie(
            initialBorrow ? { ...this.game(), rolls: 1 } : this.game(),
            command.id,
            command.held,
            command.slot,
          ),
        );
        if (initialBorrow) this.state.rolls = 0;
        break;
      case "sort":
        this.apply(sortRack(this.game()));
        break;
      case "holdAll":
        this.apply(
          holdAllDice(
            initialBorrow ? { ...this.game(), rolls: 1 } : this.game(),
          ),
        );
        if (initialBorrow) this.state.rolls = 0;
        break;
      case "move":
        if (!this.state.rolls && !initialBorrow)
          throw new Error("먼저 주사위를 굴려 주세요.");
        this.apply(
          holdDie(
            initialBorrow ? { ...this.game(), rolls: 1 } : this.game(),
            command.id,
            false,
          ),
        );
        if (initialBorrow) this.state.rolls = 0;
        this.state.positions[command.id] = { x: command.x, y: command.y };
        break;
      case "score": {
        if (
          this.state.special.rule === "delegate" &&
          !this.state.special.turn.delegated
        ) {
          throw new Error("대신 굴리기 또는 추가 굴리기를 먼저 완료해 주세요.");
        }
        const game =
            initialBorrow && this.state.special.turn.borrowedAll
              ? { ...this.game(), rolls: 1 }
              : this.game(),
          next = recordScore(game, command.category);
        if (next === game) throw new Error("선택할 수 없는 족보입니다.");
        next.scores[command.category] = this.special.award(command.category);
        this.special.recordResult(
          totals(next.scores).total - totals(game.scores).total,
          command.category,
        );
        player.lastCategory = command.category;
        this.apply(next);
        this.state.turnAdvanceAt = now + 500;
        break;
      }
    }
  }
  connected(id: string, value: boolean, now: number): void {
    const player = this.player(id);
    player.connected = value;
    this.host();
    if (
      !value &&
      id === this.state.activeId &&
      this.timeoutRollTurnId !== this.state.turnId
    )
      this.state.deadline = Math.max(this.state.deadline, now + 60_000);
  }
  private get turnDuration(): number {
    // Preserve the short clock injected by rule tests; real rooms use settings.
    return this.turnMs === 90_000
      ? this.state.settings.turnSeconds * 1000
      : this.turnMs;
  }
  leave(id: string, now: number): void {
    const player = this.player(id);
    player.connected = false;
    player.forfeited = true;
    this.requests.delete(id);
    if (this.state.phase === "waiting")
      this.state.players = this.state.players.filter(
        (value) => value.id !== id,
      );
    this.host();
    if (
      this.state.phase === "playing" &&
      (this.activePlayers().length <= 1 || this.state.activeId === id)
    )
      this.advance(now);
  }
  tick(now: number): boolean {
    if (this.state.phase !== "playing") return false;
    if (this.state.turnAdvanceAt) {
      if (now < this.state.turnAdvanceAt) return false;
      this.advance(now);
      return true;
    }
    if (this.state.roll && now < this.state.roll.endsAt) return false;
    if (this.timeoutRecordAt !== null && now < this.timeoutRecordAt)
      return false;
    const previousRollId = this.state.rollId;
    if (this.special.auto(now)) {
      // A special event may itself supply the expired turn's automatic roll.
      if (
        now >= this.state.deadline &&
        this.state.special.turn.step === "normal" &&
        this.state.rollId !== previousRollId &&
        this.state.roll?.id === this.state.rollId
      ) {
        this.timeoutRollTurnId = this.state.turnId;
        this.state.rolls = Math.max(1, this.state.rolls);
      }
      return true;
    }
    if (now < this.state.deadline) return false;
    if (this.state.special.turn.step !== "normal") {
      return false;
    }
    if (
      this.state.special.rule === "delegate" &&
      !this.state.special.turn.delegated
    ) {
      this.special.forceDelegate(now);
      this.state.deadline = now + 30_000;
      return true;
    }
    const player = this.player(this.state.activeId);
    // Publish the automatic roll first, retaining the expired deadline (0s).
    // A later tick records its result, after every client has had time to animate.
    if (this.timeoutRollTurnId !== this.state.turnId && canRoll(this.game())) {
      this.timeoutRollTurnId = this.state.turnId;
      this.special.roll(this.state.activeId, now);
      return true;
    }
    let category = -1;
    let bestTotal = -Infinity;
    for (const [index, recorded] of player.scores.entries()) {
      if (recorded !== null) continue;
      const candidate = [...player.scores];
      candidate[index] = this.special.award(index);
      const total = totals(candidate).total;
      // Strict comparison keeps category display order as the tie-breaker.
      if (total > bestTotal) {
        category = index;
        bestTotal = total;
      }
    }
    if (category < 0) {
      this.advance(now);
      return true;
    }
    const next = recordScore(this.game(), category);
    next.scores[category] = this.special.award(category);
    this.special.recordResult(
      totals(next.scores).total - totals(this.game().scores).total,
      category,
    );
    this.apply(next);
    player.lastCategory = category;
    this.advance(now);
    return true;
  }
  snapshot(now: number): RoomSnapshot {
    return { ...this.state, serverTime: now };
  }
  private get timeoutRecordAt(): number | null {
    return this.timeoutRollTurnId === this.state.turnId && this.state.roll
      ? this.state.roll.endsAt + AUTO_SCORE_DELAY_MS
      : null;
  }
  nextDeadline(now: number): number {
    if (this.state.turnAdvanceAt) return this.state.turnAdvanceAt;
    if (this.timeoutRecordAt !== null) return this.timeoutRecordAt;
    const times = [
      this.state.special.turn.step !== "normal" &&
      this.state.special.turn.deadline
        ? this.state.special.turn.deadline
        : this.state.deadline,
    ].filter((value) => value > 0);
    if (this.state.roll && this.state.roll.endsAt > now)
      return Math.max(Math.min(...times), this.state.roll.endsAt);
    return Math.min(...times);
  }
  persist(): PersistedMatch {
    return {
      state: structuredClone(this.state),
      requests: [...this.requests].map(([id, requests]) => [id, [...requests]]),
      timeoutRollTurnId: this.timeoutRollTurnId,
    };
  }
  static restore(saved: PersistedMatch, randomDie: () => DieValue): Match {
    const match = new Match(saved.state.code, randomDie);
    Object.assign(match.state, saved.state);
    match.state.turnAdvanceAt ??= 0;
    match.timeoutRollTurnId = saved.timeoutRollTurnId ?? null;
    match.state.settings.specialRules ??= false;
    match.state.settings.specialChance ??= 1;
    match.state.special ??= newSpecialState();
    match.state.special.calls ??= {};
    for (const player of match.state.players) player.adjustment ??= 0;
    saved.requests.forEach(([id, requests]) =>
      match.requests.set(id, new Set(requests)),
    );
    match.host();
    return match;
  }
}
export interface PersistedMatch {
  timeoutRollTurnId?: number | null;
  state: RoomSnapshot;
  requests: [string, string[]][];
}
