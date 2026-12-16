import { DIE_IDS, canRoll, newGame, totals } from "../shared/game";
import type { DieId, DieValue } from "../shared/game";
import {
  SPECIAL_RULES,
  normalSpecialTurn,
  specialScore,
} from "../shared/specialRules";
import type { Command, RoomSnapshot } from "../shared/protocol";

const ACTION_MS = 30_000;
export class SpecialRound {
  constructor(
    private readonly state: RoomSnapshot,
    private readonly die: () => DieValue,
    private readonly random: () => number,
    private readonly duration: number,
  ) {}
  private get special() {
    return this.state.special;
  }
  private others() {
    return this.state.players.filter(
      (p) => p.id !== this.state.activeId && p.connected && !p.forfeited,
    );
  }
  private shuffle<T>(values: readonly T[]): T[] {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [result[i], result[j]] = [result[j]!, result[i]!];
    }
    return result;
  }
  private index(length: number) {
    return Math.min(length - 1, Math.floor(this.random() * length));
  }
  completeRound(): void {
    const eligible = this.state.players.filter((p) => !p.forfeited);
    if (
      !eligible.every((p) =>
        this.special.completed.some((r) => r.playerId === p.id),
      )
    )
      return;
    if (
      this.special.rule !== "allin" ||
      this.special.settlement?.round === this.special.round ||
      !eligible.length
    )
      return;
    const results = this.special.completed.filter((r) =>
      eligible.some((p) => p.id === r.playerId),
    );
    const best = (this.special.direction === "high" ? Math.max : Math.min)(
      ...results.map((r) => r.sum),
    );
    const winners = results
      .filter((r) => r.sum === best)
      .map((r) => r.playerId);
    const pool = results.reduce((sum, result) => sum + (result.points ?? 0), 0);
    for (const p of eligible) {
      const result = results.find((result) => result.playerId === p.id);
      const before = totals(p.scores).total;
      if (result?.category !== undefined)
        p.scores[result.category] = winners.includes(p.id)
          ? pool / winners.length
          : 0;
      const removed = before - totals(p.scores).total;
      p.adjustment +=
        removed -
        (result?.points ?? 0) +
        (winners.includes(p.id) ? pool / winners.length : 0);
    }
    this.special.settlement = {
      round: this.special.round,
      winners,
      winningSum: best,
      pool,
    };
  }
  beginTurn(now: number): void {
    const eligible = this.state.players.filter((p) => !p.forfeited);
    if (
      !this.special.round ||
      eligible.every((p) =>
        this.special.completed.some((r) => r.playerId === p.id),
      )
    ) {
      this.completeRound();
      this.special.round = Math.min(12, this.special.round + 1);
      this.special.completed = [];
      this.special.calls = {};
      this.special.rule =
        this.state.settings.specialRules &&
        this.random() < this.state.settings.specialChance
          ? SPECIAL_RULES[this.index(SPECIAL_RULES.length)]!.id
          : null;
      this.special.direction = this.random() < 0.5 ? "high" : "low";
      this.special.bonus = 10 + this.index(21);
      this.special.targets = {};
      const systemDice = DIE_IDS.map(() => this.die());
      const start = this.index(6);
      for (const [index, p] of eligible.entries()) {
        const target = (((start + index) % 6) + 1) as DieValue;
        const selected = this.shuffle(DIE_IDS).slice(0, 1 + this.index(5));
        const faces = DIE_IDS.map((id) =>
          selected.includes(id)
            ? ([
                target,
                target,
                target,
                ...this.shuffle(
                  [1, 2, 3, 4, 5, 6].filter((v) => v !== target),
                ).slice(0, 3),
              ] as DieValue[])
            : ([1, 2, 3, 4, 5, 6] as DieValue[]),
        );
        this.special.targets[p.id] = {
          target,
          lockedDie: this.index(5),
          faces,
          multiplier: this.random() < 0.5 ? 2 : 0.5,
          systemDice: [...systemDice],
        };
      }
    }
    this.special.turn = normalSpecialTurn();
    if (this.special.rule === "weighted") {
      const faces = this.special.targets[this.state.activeId]!.faces;
      this.state.dice = DIE_IDS.map((id) => faces[id]![0]!);
    }
    if (this.special.rule === "fixed") {
      const target = this.special.targets[this.state.activeId]!;
      this.state.dice[target.lockedDie] = target.target as DieValue;
      this.state.held[target.lockedDie] = true;
      this.state.rackSlots[0] = target.lockedDie as DieId;
    }
    if (this.special.rule === "together") {
      const selected = this.shuffle([
        this.state.activeId,
        ...this.shuffle(this.others().map((p) => p.id)).slice(0, 4),
      ]);
      this.special.turn.owners = DIE_IDS.map(
        (_, i) => selected[i % selected.length]!,
      );
      this.wait("together", "", now);
    }
  }
  private wait(
    step: RoomSnapshot["special"]["turn"]["step"],
    actorId: string,
    now: number,
  ): void {
    Object.assign(this.special.turn, {
      step,
      actorId,
      deadline: now + ACTION_MS,
    });
  }
  locked(id: number): boolean {
    return (
      this.special.rule === "fixed" &&
      this.special.targets[this.state.activeId]?.lockedDie === id
    );
  }
  private draw(id: number): DieValue {
    const value = this.die();
    return (
      this.special.rule === "weighted"
        ? (this.special.targets[this.state.activeId]?.faces[id]?.[value - 1] ??
          value)
        : value
    ) as DieValue;
  }
  private animate(ids: readonly number[], now: number): void {
    for (const id of ids) this.state.dice[id] = this.draw(id);
    this.state.rollId++;
    this.state.roll = {
      id: this.state.rollId,
      startsAt: now,
      endsAt: now + this.duration,
      dice: [...this.state.dice],
      held: DIE_IDS.map((id) => !ids.includes(id)),
    };
  }
  forceDelegate(now: number): void {
    const others = this.others();
    if (!others.length) {
      this.special.turn.delegated = true;
      return;
    }
    this.wait("forcedDelegate", others[this.index(others.length)]!.id, now);
    this.special.calls[this.state.activeId] = {
      targetId: this.special.turn.actorId,
      status: "forced",
    };
  }
  roll(actor: string, now: number, selected?: readonly number[]): void {
    const turn = this.special.turn;
    if (turn.step === "borrow") {
      if (actor !== turn.actorId)
        throw new Error("선택된 참가자만 이벤트 주사위를 굴릴 수 있습니다.");
      turn.borrowedDice = DIE_IDS.map(() => this.die());
      turn.borrowEndsAt = now + this.duration;
      this.state.rollId++;
      this.wait("borrowPick", this.state.activeId, now);
      return;
    }
    if (turn.step === "together") {
      const ids = DIE_IDS.filter(
        (id) => turn.owners[id] === actor && !turn.thrown[id],
      );
      if (!ids.length) throw new Error("배정된 주사위가 없습니다.");
      this.animate(ids, now);
      for (const id of ids) turn.thrown[id] = true;
      turn.deadline = now + 30_000;
      if (turn.thrown.every(Boolean)) {
        this.state.rolls = 1;
        turn.step = "normal";
        turn.deadline = 0;
      }
      return;
    }
    if (turn.step === "forcedDelegate") {
      if (
        actor !== turn.actorId ||
        !selected?.length ||
        new Set(selected).size !== selected.length
      )
        throw new Error("선출된 참가자가 주사위를 1개 이상 선택해야 합니다.");
      for (const id of selected) this.state.held[id] = false;
      this.state.rackSlots = this.state.rackSlots.map((id) =>
        id !== null && selected.includes(id) ? null : id,
      );
      this.animate(selected, now);
      turn.delegated = true;
      const call = this.special.calls[this.state.activeId];
      if (call) call.status = "done";
      turn.step = "normal";
      turn.deadline = 0;
      return;
    }
    if (turn.step !== "normal" && turn.step !== "delegate")
      throw new Error("스페셜 이벤트를 먼저 완료해 주세요.");
    if (
      actor !== (turn.step === "delegate" ? turn.actorId : this.state.activeId)
    )
      throw new Error("굴리기 담당자가 아닙니다.");
    const active = this.state.players.find(
      (p) => p.id === this.state.activeId,
    )!;
    if (!canRoll({ ...newGame(), ...this.state, scores: active.scores }))
      throw new Error("더 굴릴 수 없습니다.");
    const delegated = turn.step === "delegate";
    this.animate(
      DIE_IDS.filter((id) => !this.state.held[id] && !this.locked(id)),
      now,
    );
    this.state.rolls++;
    if (delegated) {
      const call = this.special.calls[this.state.activeId];
      if (call) call.status = "done";
      turn.delegated = true;
      turn.step = "normal";
      turn.deadline = 0;
    }
    if (
      this.special.rule === "delegate" &&
      this.state.rolls === 3 &&
      !turn.delegated
    )
      this.forceDelegate(now);
  }
  handle(actor: string, command: Command, now: number): boolean {
    const turn = this.special.turn;
    if (command.type === "specialRoll") {
      this.roll(actor, now, command.ids);
      return true;
    }
    if (command.type === "specialSelect") {
      if (
        actor !== this.state.activeId ||
        !this.others().some((p) => p.id === command.playerId)
      )
        throw new Error("다른 접속 중인 참가자를 선택해 주세요.");
      if (
        command.action === "delegate" &&
        this.special.rule === "delegate" &&
        turn.step === "normal" &&
        this.state.rolls < 3 &&
        this.state.held.some((v) => !v)
      ) {
        this.wait("delegate", command.playerId, now);
        this.special.calls[this.state.activeId] = {
          targetId: command.playerId,
          status: "calling",
        };
      } else if (
        command.action === "borrow" &&
        this.special.rule === "borrow" &&
        turn.step === "normal" &&
        !turn.borrowUsed
      ) {
        turn.borrowUsed = true;
        this.wait("borrow", command.playerId, now);
      } else throw new Error("지금은 참가자를 호출할 수 없습니다.");
      return true;
    }
    if (command.type === "borrowTake") {
      if (
        actor !== this.state.activeId ||
        turn.step !== "borrowPick" ||
        now < turn.borrowEndsAt
      )
        throw new Error("이벤트 결과를 기다려 주세요.");
      if (
        new Set(command.picks.map((p) => p.source)).size !==
          command.picks.length ||
        new Set(command.picks.map((p) => p.target)).size !==
          command.picks.length
      )
        throw new Error("같은 주사위를 중복해서 가져올 수 없습니다.");
      const nextSlots = [...this.state.rackSlots];
      for (const pick of command.picks) {
        const slot =
          pick.slot ??
          (nextSlots.includes(pick.target)
            ? nextSlots.indexOf(pick.target)
            : nextSlots.indexOf(null));
        if (
          slot < 0 ||
          (nextSlots[slot] !== null && nextSlots[slot] !== pick.target)
        )
          throw new Error("선택한 배치대 위치가 변경되었습니다.");
        const previous = nextSlots.indexOf(pick.target);
        if (previous >= 0) nextSlots[previous] = null;
        nextSlots[slot] = pick.target;
      }
      for (const pick of command.picks) {
        this.state.dice[pick.target] = turn.borrowedDice[
          pick.source
        ] as DieValue;
        this.state.held[pick.target] = true;
      }
      this.state.rackSlots = nextSlots;
      turn.borrowed = command.picks.length > 0;
      turn.borrowedAll = command.picks.length === 5;
      turn.step = "normal";
      turn.deadline = 0;
      return true;
    }
    return false;
  }
  award(category: number): number {
    return specialScore(
      this.state.dice,
      category,
      this.special,
      this.state.activeId,
    );
  }
  recordResult(points: number, category: number): void {
    if (!this.special.completed.some((r) => r.playerId === this.state.activeId))
      this.special.completed.push({
        playerId: this.state.activeId,
        points,
        category,
        sum: this.state.dice.reduce<number>((a, b) => a + b, 0),
      });
  }
  auto(now: number): boolean {
    const turn = this.special.turn;
    if (!turn.deadline || now < turn.deadline) return false;
    if (turn.step === "chooseBorrow") {
      const others = this.others();
      if (others.length)
        this.wait("borrow", others[this.index(others.length)]!.id, now);
      else {
        turn.step = "normal";
        turn.deadline = 0;
      }
    } else if (turn.step === "borrowPick") {
      this.handle(
        this.state.activeId,
        {
          type: "borrowTake",
          picks: [],
          requestId: "auto",
          turnId: this.state.turnId,
          rollId: this.state.rollId,
        },
        now,
      );
    } else if (turn.step === "together") {
      const pending = DIE_IDS.filter((id) => !turn.thrown[id]);
      this.animate(pending, now);
      turn.thrown.fill(true);
      turn.step = "normal";
      turn.deadline = 0;
      this.state.rolls = 1;
    } else if (turn.step === "forcedDelegate")
      this.roll(turn.actorId, now, DIE_IDS);
    else if (turn.step === "borrow" || turn.step === "delegate")
      this.roll(turn.actorId, now);
    else return false;
    return true;
  }
}
