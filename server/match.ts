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

const positions = () =>
  Array.from({ length: 5 }, (_, i) => ({
    x: 0.25 + (i % 2) * 0.5,
    y: 0.2 + Math.floor(i / 2) * 0.28,
  }));
export class Match {
  readonly state: RoomSnapshot;
  private readonly requests = new Map<string, Set<string>>();
  constructor(
    code: string,
    private readonly randomDie: () => DieValue,
    private readonly duration = 1850,
    private readonly turnMs = 90_000,
  ) {
    const game = newGame();
    this.state = {
      code,
      phase: "waiting",
      hostId: "",
      settings: { turnSeconds: 90, maxPlayers: MAX_PLAYERS },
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
      serverTime: 0,
      ranking: [],
    };
  }
  join(id: string, nickname: string, random: number): void {
    if (
      this.state.phase !== "waiting" ||
      this.state.players.length >= this.state.settings.maxPlayers
    )
      throw new Error("입장할 수 없는 방입니다.");
    const seat =
      Array.from({ length: MAX_PLAYERS }, (_, index) => index).find(
        (value) => !this.state.players.some((player) => player.seat === value),
      ) ?? 0;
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
    });
    if (!this.state.hostId) this.state.hostId = id;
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
  }
  private finish(): void {
    this.state.phase = "finished";
    this.state.deadline = 0;
    const ordered = [...this.state.players].sort(
      (a, b) =>
        Number(a.forfeited) - Number(b.forfeited) ||
        totals(b.scores).total - totals(a.scores).total,
    );
    let rank = 1;
    this.state.ranking = ordered.map((player, index) => {
      const previous = ordered[index - 1];
      const total = totals(player.scores).total;
      if (
        previous &&
        (previous.forfeited !== player.forfeited ||
          totals(previous.scores).total !== total)
      )
        rank = index + 1;
      return { playerId: player.id, rank, total, forfeited: player.forfeited };
    });
  }
  private advance(now: number): void {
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
      break;
    }
  }
  command(id: string, command: Command, now: number): void {
    const player = this.player(id);
    if (!player.connected || player.forfeited)
      throw new Error("현재 조작할 수 없습니다.");
    const seen = this.requests.get(id) ?? new Set<string>();
    if (seen.has(command.requestId)) return;
    seen.add(command.requestId);
    if (seen.size > 256) {
      const first = seen.values().next().value;
      if (first) seen.delete(first);
    }
    this.requests.set(id, seen);
    if (command.type === "settings" || command.type === "kick") {
      if (id !== this.state.hostId || this.state.phase !== "waiting")
        throw new Error("대기 중인 방장만 사용할 수 있습니다.");
      if (command.type === "settings") {
        if (command.settings.maxPlayers < this.state.players.length)
          throw new Error("현재 참가자 수보다 적게 설정할 수 없습니다.");
        this.state.settings = { ...command.settings };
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
      });
      this.state.phase = "waiting";
      this.state.activeId = "";
      this.state.roll = null;
      this.state.rolls = 0;
      this.state.held = newGame().held;
      this.state.rackSlots = newGame().rackSlots;
      this.state.ranking = [];
      this.state.deadline = 0;
      this.state.turnId++;
      return;
    }
    if (
      this.state.phase !== "playing" ||
      id !== this.state.activeId ||
      command.turnId !== this.state.turnId ||
      command.rollId !== this.state.rollId ||
      now >= this.state.deadline ||
      (this.state.roll && now < this.state.roll.endsAt)
    )
      throw new Error("차례 또는 게임 상태가 변경됐습니다.");
    switch (command.type) {
      case "roll": {
        if (!canRoll(this.game())) throw new Error("더 굴릴 수 없습니다.");
        this.state.dice = this.state.dice.map((value, i) =>
          this.state.held[i] ? value : this.randomDie(),
        );
        this.state.rolls++;
        this.state.rollId++;
        this.state.roll = {
          id: this.state.rollId,
          startsAt: now,
          endsAt: now + this.duration,
          dice: [...this.state.dice],
          held: [...this.state.held],
        };
        break;
      }
      case "hold":
        this.apply(
          holdDie(this.game(), command.id, command.held, command.slot),
        );
        break;
      case "sort":
        this.apply(sortRack(this.game()));
        break;
      case "holdAll":
        this.apply(holdAllDice(this.game()));
        break;
      case "move":
        if (!this.state.rolls) throw new Error("먼저 주사위를 굴려 주세요.");
        this.apply(holdDie(this.game(), command.id, false));
        this.state.positions[command.id] = { x: command.x, y: command.y };
        break;
      case "score": {
        const game = this.game(),
          next = recordScore(game, command.category);
        if (next === game) throw new Error("선택할 수 없는 족보입니다.");
        player.lastCategory = command.category;
        this.apply(next);
        this.advance(now);
        break;
      }
    }
  }
  connected(id: string, value: boolean, now: number): void {
    const player = this.player(id);
    player.connected = value;
    this.host();
    if (!value && id === this.state.activeId)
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
    if (this.state.phase !== "playing" || now < this.state.deadline)
      return false;
    const player = this.player(this.state.activeId);
    if (!this.state.rolls) {
      this.state.dice = this.state.dice.map(() => this.randomDie());
      this.state.rolls = 1;
    }
    const category = player.scores.findIndex((value) => value === null);
    this.apply(recordScore(this.game(), category));
    player.lastCategory = category;
    this.advance(now);
    return true;
  }
  snapshot(now: number): RoomSnapshot {
    return { ...this.state, serverTime: now };
  }
  persist(): PersistedMatch {
    return {
      state: structuredClone(this.state),
      requests: [...this.requests].map(([id, requests]) => [id, [...requests]]),
    };
  }
  static restore(saved: PersistedMatch, randomDie: () => DieValue): Match {
    const match = new Match(saved.state.code, randomDie);
    Object.assign(match.state, saved.state);
    saved.requests.forEach(([id, requests]) =>
      match.requests.set(id, new Set(requests)),
    );
    return match;
  }
}
export interface PersistedMatch {
  state: RoomSnapshot;
  requests: [string, string[]][];
}
