// The usual ways an exam problem fixes the height of a pyramid or a leaning prism, from basic to advanced.
// Lengths come from the conditions of each problem, so the figure has the right proportions; solid-cases.test.ts checks those conditions.
import { DEFAULT_NAMES, newSolid, usualTurn, type Shape, type Solid } from "./solid.ts";

export const LEVELS = ["Cơ bản", "Vận dụng", "Nâng cao"] as const;
export type Case = {
  id: string; level: (typeof LEVELS)[number]; name: string;
  /** What the problem gives. */ given: string;
  /** Why the foot is there. */ why: string;
  shape: Shape; draw: Partial<Solid>;
};

const M = (a: string, b: string, name = "M", id = "p0") => ({ id, name, a, b });
const { sqrt } = Math;
const BARE: Solid["show"] = ["height", "shade", "right", "construct"]; // without the diagonals or the median

export const CASES: Case[] = [
  // ------------------------------------------------------------------------------------------------ Cơ bản
  {
    id: "sa-vuong", level: "Cơ bản", name: "SA ⊥ đáy, đáy hình vuông", shape: "pyramid4",
    given: "ABCD là hình vuông cạnh a, SA ⊥ (ABCD), SA = a√2.",
    why: "SA ⊥ (ABCD) nên SA là đường cao, chân đường cao là A.",
    draw: { turn: -66, tilt: 20, base: "square", a: 4, h: 4 * sqrt(2), foot: "A" },
  },
  {
    id: "sa-tam-giac-vuong", level: "Cơ bản", name: "SA ⊥ đáy, đáy tam giác vuông tại B", shape: "pyramid3",
    given: "ABC vuông tại B, AB = 3a, BC = 4a, SA ⊥ (ABC).",
    why: "SA ⊥ (ABC) nên SA là đường cao. BC ⊥ AB và BC ⊥ SA nên BC ⊥ (SAB), suy ra tam giác SBC vuông tại B.",
    draw: { turn: -118, tilt: 20, show: BARE, base: "rightB", a: 3, b: 4, h: 4, foot: "A", angles: [{ a: "v1", b: "v2", c: "v3", right: true }] },
  },
  {
    id: "hai-mat-vuong", level: "Cơ bản", name: "Hai mặt bên (SAB), (SAD) cùng ⊥ đáy", shape: "pyramid4",
    given: "ABCD là hình chữ nhật, (SAB) ⊥ (ABCD) và (SAD) ⊥ (ABCD).",
    why: "Hai mặt phẳng cùng vuông góc với đáy thì giao tuyến của chúng vuông góc với đáy: (SAB) ∩ (SAD) = SA nên SA ⊥ (ABCD).",
    draw: { turn: -62, tilt: 20, base: "rect", a: 4, b: 3, h: 4.5, foot: "A" },
  },
  {
    id: "chop-deu-3", level: "Cơ bản", name: "Chóp tam giác đều", shape: "pyramid3",
    given: "S.ABC là hình chóp đều, cạnh đáy 2a, cạnh bên 3a.",
    why: "SA = SB = SC và ABC đều nên chân đường cao là tâm của đáy, cũng là trọng tâm G: SG ⊥ (ABC), AG = 2/3 AM.",
    draw: { turn: -8, tilt: 20, base: "equal", a: 4, h: sqrt(36 - 16 / 3), foot: "center", show: ["height", "diagonals", "shade", "right"], points: [M("v2", "v3")] },
  },
  {
    id: "chop-deu-4", level: "Cơ bản", name: "Chóp tứ giác đều", shape: "pyramid4",
    given: "S.ABCD là hình chóp đều, tất cả các cạnh bằng a.",
    why: "SA = SB = SC = SD và ABCD là hình vuông nên chân đường cao là tâm O = AC ∩ BD: SO ⊥ (ABCD).",
    draw: { turn: -62, tilt: 20, base: "square", a: 4, h: 2 * sqrt(2), foot: "center" },
  },
  {
    id: "mat-deu-vuong", level: "Cơ bản", name: "Mặt bên SAB đều ⊥ đáy, đáy hình vuông", shape: "pyramid4",
    given: "ABCD là hình vuông cạnh a, tam giác SAB đều, (SAB) ⊥ (ABCD).",
    why: "Gọi H là trung điểm AB thì SH ⊥ AB. Vì (SAB) ⊥ (ABCD) theo giao tuyến AB nên SH ⊥ (ABCD), SH = a√3/2.",
    draw: { turn: -60, tilt: 20, base: "square", a: 4, h: 2 * sqrt(3), foot: { a: "v1", b: "v2", k: 0.5 } },
  },
  {
    id: "mat-deu-tam-giac", level: "Cơ bản", name: "Mặt bên SAB đều ⊥ đáy, đáy tam giác đều", shape: "pyramid3",
    given: "ABC và SAB là các tam giác đều cạnh a, (SAB) ⊥ (ABC).",
    why: "Gọi H là trung điểm AB thì SH ⊥ AB, mà (SAB) ⊥ (ABC) nên SH ⊥ (ABC). Đồng thời CH ⊥ AB nên AB ⊥ (SHC).",
    draw: { turn: -20, tilt: 20, show: BARE, base: "equal", a: 4, h: 2 * sqrt(3), foot: { a: "v1", b: "v2", k: 0.5 }, links: [{ a: "foot", b: "v3" }] },
  },
  // ------------------------------------------------------------------------------------------------ Vận dụng
  {
    id: "sbc-deu", level: "Vận dụng", name: "SBC đều ⊥ đáy, đáy vuông tại A có góc B = 30°", shape: "pyramid3",
    given: "ABC vuông tại A, góc ABC = 30°, SBC đều cạnh a, (SBC) ⊥ (ABC).",
    why: "H là trung điểm BC thì SH ⊥ BC nên SH ⊥ (ABC). Vì ABC vuông tại A nên HA = HB = HC, suy ra SA = SB = SC.",
    draw: { turn: -48, tilt: 20, show: BARE, base: "rightA", a: 2 * sqrt(3), b: 2, h: 2 * sqrt(3), foot: { a: "v2", b: "v3", k: 0.5 }, links: [{ a: "foot", b: "v1" }] },
  },
  {
    id: "sbc-30", level: "Vận dụng", name: "(SBC) ⊥ đáy, H trên BC tính từ góc SBC", shape: "pyramid3",
    given: "ABC vuông tại B, BA = 3a, BC = 4a, (SBC) ⊥ (ABC), SB = 2a√3, góc SBC = 30°.",
    why: "Kẻ SH ⊥ BC thì SH ⊥ (ABC). BH = SB.cos30° = 3a nên BH = 3/4 BC; SH = SB.sin30° = a√3.",
    draw: { turn: -118, tilt: 22, show: BARE,
      base: "rightB", a: 3, b: 4, h: sqrt(3), foot: { a: "v2", b: "v3", k: 0.75 },
      angles: [{ a: "v1", b: "v2", c: "v3", right: true }],
    },
  },
  {
    id: "sab-vuong-tai-s", level: "Vận dụng", name: "(SAB) ⊥ đáy, SA = a, SB = a√3, AB = 2a", shape: "pyramid4",
    given: "ABCD là hình vuông cạnh 2a, SA = a, SB = a√3, (SAB) ⊥ (ABCD).",
    why: "SA² + SB² = AB² nên SAB vuông tại S. Kẻ SH ⊥ AB thì SH ⊥ (ABCD), AH = SA²/AB = a/2 = 1/4 AB, SH = a√3/2.",
    draw: { turn: -62, tilt: 30, base: "square", a: 4, h: sqrt(3), foot: { a: "v1", b: "v2", k: 0.25 }, angles: [{ a: "v1", b: "v0", c: "v2", right: true }] },
  },
  {
    id: "h-tren-ac", level: "Vận dụng", name: "H trên AC, AH = AC/4", shape: "pyramid4",
    given: "ABCD là hình vuông cạnh a, SA = a, hình chiếu của S trên (ABCD) là H thuộc AC với AH = AC/4.",
    why: "SH ⊥ (ABCD) với H thuộc AC nên (SAC) ⊥ (ABCD). AH = a√2/4, SH = √(SA² − AH²) = a√14/4.",
    draw: { turn: -62, tilt: 20, base: "square", a: 4, h: sqrt(14), foot: { a: "v1", b: "v3", k: 0.25 } },
  },
  {
    id: "ha-2hb", level: "Vận dụng", name: "H trên AB, HA = 2HB, góc SC và đáy 60°", shape: "pyramid3",
    given: "ABC đều cạnh a, hình chiếu của S trên (ABC) là H thuộc AB với HA = 2HB, góc giữa SC và (ABC) bằng 60°.",
    why: "SH ⊥ (ABC) nên HC là hình chiếu của SC, góc SCH = 60°. HC = a√7/3, SH = HC.tan60° = a√21/3.",
    draw: { turn: -46, tilt: 20, show: BARE, base: "equal", a: 3, h: sqrt(21), foot: { a: "v1", b: "v2", k: 2 / 3 }, links: [{ a: "foot", b: "v3" }], angles: [{ a: "v0", b: "v3", c: "foot" }] },
  },
  {
    id: "canh-ben-bang", level: "Vận dụng", name: "SA = SB = SC, đáy vuông tại B", shape: "pyramid3",
    given: "ABC vuông tại B, SA = SB = SC.",
    why: "Các cạnh bên bằng nhau nên HA = HB = HC: H là tâm đường tròn ngoại tiếp đáy. ABC vuông tại B nên H là trung điểm cạnh huyền AC.",
    draw: { turn: -118, tilt: 20, show: BARE,
      base: "rightB", a: 3, b: 4, h: 4, foot: { a: "v1", b: "v3", k: 0.5 }, links: [{ a: "foot", b: "v2" }],
      angles: [{ a: "v1", b: "v2", c: "v3", right: true }],
    },
  },
  {
    id: "thang-vuong-ad", level: "Vận dụng", name: "Thang vuông tại A, D; (SBI), (SCI) ⊥ đáy", shape: "pyramid4",
    given: "ABCD là hình thang vuông tại A và D, AB = AD = 2a, CD = a, I là trung điểm AD, (SBI) và (SCI) cùng ⊥ (ABCD), góc giữa (SBC) và (ABCD) bằng 60°.",
    why: "(SBI) ∩ (SCI) = SI nên SI ⊥ (ABCD). Kẻ IK ⊥ BC thì BC ⊥ (SIK), góc SKI = 60°. IK = 3a√5/5, SI = 3a√15/5.",
    draw: { turn: -106, tilt: 20,
      base: "trapAD", a: 4, b: 4, c: 2, h: (6 * sqrt(15)) / 5, foot: { a: "v1", b: "v4", k: 0.5 }, footName: "I", show: BARE,
      points: [{ id: "p0", name: "K", a: "v2", b: "v3", from: "foot" }],
      links: [{ a: "foot", b: "v2" }, { a: "foot", b: "v3" }, { a: "foot", b: "p0" }, { a: "v0", b: "p0" }],
      angles: [{ a: "foot", b: "p0", c: "v2", right: true }],
    },
  },
  {
    id: "thoi-60", level: "Vận dụng", name: "Hình thoi góc A = 60°, SA = SB = SD", shape: "pyramid4",
    given: "ABCD là hình thoi cạnh a, góc BAD = 60°, SA = SB = SD.",
    why: "Tam giác ABD đều. SA = SB = SD nên chân đường cao H là tâm của tam giác ABD: H thuộc AC và AH = 2/3 AO = 1/3 AC.",
    draw: { turn: -54, tilt: 20, base: "rhombus", a: 4, angle: 60, h: 4, foot: { a: "v1", b: "v3", k: 1 / 3 } },
  },
  {
    id: "thang-vuong-ab", level: "Vận dụng", name: "Thang vuông tại A, B; SA ⊥ đáy", shape: "pyramid4",
    given: "ABCD là hình thang vuông tại A và B, AB = BC = a, AD = 2a, SA ⊥ (ABCD), SA = a√2.",
    why: "SA là đường cao. Gọi E là trung điểm AD thì ABCE là hình vuông, CE = AD/2 nên AC ⊥ CD, suy ra CD ⊥ (SAC).",
    draw: { turn: -50, tilt: 20,
      base: "trapAB", a: 2, b: 4, c: 2, h: 2 * sqrt(2), foot: "A", show: BARE, points: [M("v1", "v4", "E")],
      links: [{ a: "v1", b: "v3" }, { a: "v3", b: "p0" }], angles: [{ a: "v1", b: "v3", c: "v4", right: true }],
    },
  },
  {
    id: "nua-luc-giac", level: "Vận dụng", name: "Nửa lục giác đều, SA ⊥ đáy", shape: "pyramid4",
    given: "ABCD là nửa lục giác đều đường kính AD = 2a, AB = BC = CD = a, SA ⊥ (ABCD).",
    why: "SA là đường cao. ABCD nội tiếp đường tròn đường kính AD nên AC ⊥ CD và AB ⊥ BD, suy ra CD ⊥ (SAC), BD ⊥ (SAB).",
    draw: { turn: -78, tilt: 20,
      base: "trapIso", a: 4, b: sqrt(3), c: 2, h: 3.5, foot: "A", show: BARE,
      links: [{ a: "v1", b: "v3" }], angles: [{ a: "v1", b: "v3", c: "v4", right: true }],
    },
  },
  {
    id: "lt-trung-diem-bc", level: "Vận dụng", name: "Lăng trụ xiên, A' chiếu xuống trung điểm BC", shape: "prism3",
    given: "ABC vuông tại A, AB = a, AC = a√3, AA' = 2a, hình chiếu của A' trên (ABC) là trung điểm H của BC.",
    why: "A'H ⊥ (ABC). BC = 2a nên AH = a, A'H = √(AA'² − AH²) = a√3.",
    draw: { turn: -40, tilt: 20, base: "rightA", lean: true, a: 2, b: 2 * sqrt(3), h: 2 * sqrt(3), foot: { a: "v1", b: "v2", k: 0.5 }, links: [{ a: "v0", b: "foot" }] },
  },
  {
    id: "lt-trong-tam", level: "Vận dụng", name: "Lăng trụ xiên, A' chiếu xuống trọng tâm", shape: "prism3",
    given: "ABC đều cạnh a, hình chiếu của A' trên (ABC) là trọng tâm G, góc giữa AA' và đáy bằng 60°.",
    why: "A'G ⊥ (ABC) nên góc A'AG = 60°. AG = a√3/3, A'G = AG.tan60° = a.",
    draw: { turn: -28, tilt: 20, base: "equal", lean: true, a: 4, h: 4, foot: "center", points: [M("v1", "v2")] },
  },
  {
    id: "lt-trung-diem-ab", level: "Vận dụng", name: "Lăng trụ xiên, A' chiếu xuống trung điểm AB", shape: "prism3",
    given: "ABC đều cạnh a, hình chiếu của A' trên (ABC) là trung điểm H của AB, góc giữa A'C và đáy bằng 60°.",
    why: "A'H ⊥ (ABC) nên góc A'CH = 60°. CH = a√3/2, A'H = CH.tan60° = 3a/2.",
    draw: { turn: -24, tilt: 20, base: "equal", lean: true, a: 4, h: 6, foot: { a: "v0", b: "v1", k: 0.5 }, links: [{ a: "foot", b: "v2" }, { a: "v3", b: "v2" }], angles: [{ a: "v3", b: "v2", c: "foot" }] },
  },
  {
    id: "lt-tam-o", level: "Vận dụng", name: "Lăng trụ tứ giác, A' chiếu xuống AC ∩ BD", shape: "box",
    given: "ABCD là hình chữ nhật, AB = a, AD = a√3, hình chiếu của A' trên (ABCD) là O = AC ∩ BD, góc giữa (ADD'A') và đáy bằng 60°.",
    why: "A'O ⊥ (ABCD). Gọi E là trung điểm AD thì OE ⊥ AD nên AD ⊥ (A'OE), góc A'EO = 60°. OE = a/2, A'O = a√3/2.",
    draw: { turn: -52, tilt: 20,
      base: "rect", lean: true, a: 3, b: 3 * sqrt(3), h: (3 * sqrt(3)) / 2, foot: "center", show: BARE,
      points: [M("v0", "v3", "E")], links: [{ a: "foot", b: "p0" }, { a: "v4", b: "p0" }], angles: [{ a: "foot", b: "p0", c: "v0", right: true }],
    },
  },
  // ------------------------------------------------------------------------------------------------ Nâng cao
  {
    id: "cn-dm", level: "Nâng cao", name: "H = CN ∩ DM (M, N là trung điểm AB, AD)", shape: "pyramid4",
    given: "ABCD là hình vuông cạnh a, M và N là trung điểm AB và AD, H = CN ∩ DM, SH ⊥ (ABCD), SH = a√3.",
    why: "Hai tam giác vuông ADM và DCN bằng nhau nên DM ⊥ CN tại H. Kết hợp DM ⊥ SH suy ra DM ⊥ (SNC). DH = 2/5 DM.",
    draw: { turn: -18, tilt: 22,
      base: "square", a: 3, h: 3 * sqrt(3), foot: { a: "v4", b: "p0", k: 0.4 }, show: BARE,
      points: [M("v1", "v2"), M("v1", "v4", "N", "p1")], links: [{ a: "v3", b: "p1" }], angles: [{ a: "v3", b: "foot", c: "v4", right: true }],
    },
  },
  {
    id: "mat-ben-cung-goc", level: "Nâng cao", name: "Các mặt bên cùng tạo với đáy góc 60°", shape: "pyramid3",
    given: "AB = 5a, BC = 6a, CA = 7a, các mặt bên cùng tạo với đáy góc 60°, chân đường cao nằm trong tam giác.",
    why: "Kẻ từ I các đoạn vuông góc xuống ba cạnh: chúng bằng nhau nên I là tâm đường tròn nội tiếp. r = S/p = 2a√6/3, SI = r.tan60° = 2a√2.",
    draw: { turn: -52, tilt: 20, base: "scalene", a: 5, b: 7, angle: (Math.acos(19 / 35) * 180) / Math.PI, h: 2 * sqrt(2), foot: "incenter", show: BARE },
  },
  {
    id: "ngoai-tiep-ngoai-day", level: "Nâng cao", name: "SA = SB = SC, đáy cân tại A góc 120° (H ngoài đáy)", shape: "pyramid3",
    given: "ABC cân tại A, AB = AC = a, góc BAC = 120°, SA = SB = SC.",
    why: "HA = HB = HC nên H là tâm đường tròn ngoại tiếp. Góc A tù nên H nằm ngoài tam giác, khác phía với A qua BC; ở đây HA = a và ABHC là hình thoi.",
    draw: { turn: -32, tilt: 20, base: "iso", a: 3, angle: 120, h: 4, foot: "circum", footName: "H", show: BARE },
  },
  {
    id: "sab-scb-vuong", level: "Nâng cao", name: "Góc SAB = góc SCB = 90° (H ngoài đáy)", shape: "pyramid3",
    given: "ABC vuông cân tại B, BA = BC = a, góc SAB = góc SCB = 90°.",
    why: "AB ⊥ SA và AB ⊥ SH nên AB ⊥ HA; tương tự CB ⊥ HC. Tứ giác ABCH có ba góc vuông và BA = BC nên là hình vuông, H đối xứng với B qua trung điểm của AC.",
    draw: { turn: -118, tilt: 20,
      base: "rightB", a: 3, b: 3, h: 3.5, foot: { a: "v2", b: "p0", k: 2 }, show: BARE,
      points: [M("v1", "v3")], links: [{ a: "foot", b: "v1" }, { a: "foot", b: "v3" }],
      angles: [{ a: "v0", b: "v1", c: "v2", right: true }, { a: "v0", b: "v3", c: "v2", right: true }],
    },
  },
];

export function caseSolid(which: Case): Solid {
  const plain = newSolid(which.shape);
  const base = which.draw.base ?? plain.base;
  return { ...plain, names: [...DEFAULT_NAMES[which.shape]], turn: usualTurn(base), ...which.draw, base };
}
