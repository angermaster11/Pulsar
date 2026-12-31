// What the robot on Home can wear. Lengths are the ones of companion.tsx: the
// centre of its head is at 0, 0, its body runs from about 90 to 176.

type Context = CanvasRenderingContext2D;
type Outfit = {
  label: string;
  /** Colour of the sleeves. Without it the hands are bare. */
  sleeve?: string;
  /** Colour of the heartbeat on its chest, as "red green blue". Without it, it is covered. */
  pulse?: string;
  /** Colours of the hands and the ears. Without them they are white. */
  gloves?: string;
  ears?: string;
  /** Behind the body. */
  back?: (c: Context, time: number) => void;
  body?: (c: Context) => void;
  /** Painted on the head, under the glass of the face. */
  helmet?: (c: Context, yaw: number) => void;
  /** On top of the head, and moving with it. */
  hat?: (c: Context, time: number) => void;
  /** In front of the face, and moving with it. */
  face?: (c: Context) => void;
  /** In the left hand, whose centre is at 0, 0. */
  held?: (c: Context) => void;
  /** Whether it hides the hand, like a shield. */
  heldInFront?: boolean;
};

const SNUG = "M-50 97C-66 138 -40 181 0 181C40 181 66 138 50 97C28 84 -28 84 -50 97Z";
const STRAIGHT = "M-50 96C-62 122 -60 150 -52 174C-26 183 26 183 52 174C60 150 62 122 50 96C28 84 -28 84 -50 96Z";
const FLARED = "M-48 96C-58 120 -64 150 -66 177C-30 187 30 187 66 177C64 150 58 120 48 96C28 84 -28 84 -48 96Z";
const HEAD = "M-24 -80H24C65 -80 98 -47 98 -6V2C98 43 65 76 24 76H-24C-65 76 -98 43 -98 2V-6C-98 -47 -65 -80 -24 -80Z";
const CAP = "M-74 -60C-74 -92 -44 -106 0 -106C44 -106 74 -92 74 -60C40 -72 -40 -72 -74 -60Z";

const fill = (c: Context, shape: string, color: string) => {
  c.fillStyle = color;
  c.fill(new Path2D(shape));
};
const line = (c: Context, shape: string, color: string, width: number) => {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(new Path2D(shape));
};
const dots = (c: Context, points: [number, number][], radius: number, color: string) => {
  c.fillStyle = color;
  for (const [x, y] of points) {
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fill();
  }
};

function star(c: Context, x: number, y: number, size: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const radius = i % 2 ? size * 0.42 : size;
    c.lineTo(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
  }
  c.fill();
}

/** Cloth with details on it, all lit from the upper left like the robot. */
function cloth(c: Context, shape: string, color: string, details?: () => void, [x, y, size] = [0, 132, 66]) {
  c.save();
  c.clip(new Path2D(shape));
  fill(c, shape, color);
  details?.();
  const shade = c.createRadialGradient(x - size * 0.4, y - size * 0.6, 0, x, y, size * 1.2);
  shade.addColorStop(0, "rgb(255 255 255 / 0.26)");
  shade.addColorStop(0.45, "rgb(255 255 255 / 0)");
  shade.addColorStop(1, "rgb(4 8 24 / 0.5)");
  c.fillStyle = shade;
  c.fillRect(x - 130, y - 130, 260, 260);
  c.restore();
}
const onHead: [number, number, number] = [0, -70, 72];

/** Moves in the wind. */
function cape(c: Context, time: number, color: string, folds: string) {
  const [a, b] = [5 * Math.sin(time * 1.7), 5 * Math.sin(time * 1.7 + 1.4)];
  cloth(c, `M-44 90C-70 118 ${-88 + a} 150 ${-92 + a} 178C${-62 + b} 170 ${-46 + a} 188 ${-22 + b} 180C${-6 + a} 188 ${10 + b} 188 ${24 + a} 180C${46 + b} 188 ${64 + a} 170 ${92 + b} 178C${88 + b} 150 70 118 44 90Z`,
    color, () => line(c, `M-40 96C-52 126 ${-58 + a} 156 ${-56 + a} 190M40 96C52 126 ${58 + b} 156 ${56 + b} 190`, folds, 3), [0, 130, 92]);
}

export const OUTFITS = {
  classic: { label: "Classic", pulse: "22 32 50" },
  hoodie: {
    label: "Hoodie", sleeve: "#5f6ee0", pulse: "255 255 255",
    back: (c) => cloth(c, "M-66 100C-70 74 -34 70 0 70C34 70 70 74 66 100C40 114 -40 114 -66 100Z", "#4552b8"),
    body: (c) => {
      cloth(c, STRAIGHT, "#5f6ee0", () => {
        line(c, "M-60 172C-26 182 26 182 60 172", "#4552b8", 12);
        fill(c, "M-24 150H24L36 168C20 173 -20 173 -36 168Z", "#4f5dcb");
        line(c, "M-24 150L-36 168M24 150L36 168", "#3e4aa8", 2);
      });
      line(c, "M-50 95C-26 110 26 110 50 95", "#7f8cf2", 9);
      line(c, "M-13 105V119M13 105V117", "#f3f5ff", 3);
    },
  },
  suit: {
    label: "Suit", sleeve: "#2e4470",
    body: (c) => cloth(c, STRAIGHT, "#2e4470", () => {
      fill(c, "M-24 84H24L0 146Z", "#f7f9fd");
      fill(c, "M-6 92H6L4 101L9 130L0 142L-9 130L-4 101Z", "#d63b4b");
      fill(c, "M-26 84L-46 92L-34 118L-40 122L0 148L-4 136Z", "#3d5789");
      fill(c, "M26 84L46 92L34 118L40 122L0 148L4 136Z", "#3d5789");
      line(c, "M0 147V184", "#1c2c4e", 2);
      dots(c, [[6, 156], [6, 168]], 2.4, "#d9b566");
      fill(c, "M27 134L31 127L35 132L39 126L43 134Z", "#f7f9fd");
    }),
  },
  kurta: {
    label: "Kurta", sleeve: "#f6e3bd",
    body: (c) => {
      cloth(c, FLARED, "#f6e3bd", () => line(c, "M-70 172C-30 182 30 182 70 172", "#d9a441", 4));
      cloth(c, "M-48 95C-58 118 -57 140 -53 160C-26 168 26 168 53 160C57 140 58 118 48 95C28 84 -28 84 -48 95Z", "#a32c45", () => {
        line(c, "M0 92V168", "#d9a441", 1.6);
        line(c, "M-60 156C-26 165 26 165 60 156", "#d9a441", 2.4);
        dots(c, [[5, 110], [5, 124], [5, 138], [5, 152]], 2.6, "#f0c766");
        fill(c, "M22 120L30 116L38 120L36 123H24Z", "#f0c766");
      });
      line(c, "M-27 92C-14 97 -6 98 -2 99M27 92C14 97 6 98 2 99", "#c24a62", 8);
    },
  },
  scientist: {
    label: "Scientist", sleeve: "#e9eef6",
    body: (c) => cloth(c, FLARED, "#f0f4fa", () => {
      fill(c, "M-26 82H26L0 144Z", "#2fa79b");
      line(c, "M-14 86L0 116L14 86", "#23857b", 3);
      line(c, "M-28 84L-38 112L-28 116L0 146M28 84L38 112L28 116L0 146V190", "#93a3bd", 2.4);
      line(c, "M20 134H42V152H20Z", "#93a3bd", 2);
      line(c, "M27 126V140", "#3577e0", 3.4);
      line(c, "M34 128V140", "#e0533f", 3.4);
      line(c, "M-44 156H-22M22 162H44", "#93a3bd", 2);
      dots(c, [[-7, 156], [-7, 170]], 2.4, "#93a3bd");
    }),
    face: (c) => {
      c.beginPath();
      for (const side of [-1, 1]) {
        c.moveTo(side * 30 + 25, -9);
        c.arc(side * 30, -9, 25, 0, Math.PI * 2);
      }
      c.moveTo(-5, -11);
      c.quadraticCurveTo(0, -16, 5, -11);
      c.moveTo(-55, -11);
      c.lineTo(-77, -15);
      c.moveTo(55, -11);
      c.lineTo(77, -15);
      c.strokeStyle = "#e8c074";
      c.lineWidth = 4;
      c.stroke();
    },
  },
  graduate: {
    label: "Graduate", sleeve: "#3450b4",
    body: (c) => cloth(c, FLARED, "#3450b4", () => {
      fill(c, "M-17 82H17L0 112Z", "#f7f9fd");
      line(c, "M0 112V190", "#263c8c", 2);
      fill(c, "M-32 82L-15 84L-4 116L-10 166L-28 166Z", "#efbd4f");
      fill(c, "M32 82L15 84L4 116L10 166L28 166Z", "#efbd4f");
      line(c, "M-28 157H-10M28 157H10", "#fff3cf", 3);
    }),
    hat: (c, time) => {
      cloth(c, "M-62 -62C-62 -84 -56 -92 0 -92C56 -92 62 -84 62 -62C36 -74 -36 -74 -62 -62Z", "#2c459f", undefined, onHead);
      cloth(c, "M0 -116L96 -95L0 -72L-96 -95Z", "#4563d2", undefined, [0, -94, 90]);
      line(c, "M-96 -95L0 -72L96 -95", "#263c8c", 3);
      c.save();
      c.translate(72, -92);
      line(c, "M-72 -3L0 0", "#efbd4f", 3);
      c.rotate(0.1 * Math.sin(time * 1.9));
      line(c, "M0 0V30", "#efbd4f", 3);
      fill(c, "M-5 28H5L8 48H-8Z", "#efbd4f");
      c.restore();
      dots(c, [[0, -95]], 4, "#efbd4f");
    },
  },
  winter: {
    label: "Winter", sleeve: "#cf4152",
    body: (c) => {
      cloth(c, STRAIGHT, "#cf4152", () => {
        line(c, "M-66 142L-55 130L-44 142L-33 130L-22 142L-11 130L0 142L11 130L22 142L33 130L44 142L55 130L66 142", "#fff4e6", 3.4);
        dots(c, [-44, -22, 0, 22, 44].map((x) => [x, 152]), 2.8, "#fff4e6");
        line(c, "M-60 172C-26 182 26 182 60 172", "#a92f3f", 10);
      });
      cloth(c, "M20 100L42 96L48 146L28 149Z", "#2d9a80", () => line(c, "M24 122L48 119M25 134L50 131", "#f6e9cf", 5));
      line(c, "M29 149V156M35 148V155M41 147V154", "#2d9a80", 2.6);
      cloth(c, "M-56 90C-34 78 34 78 56 90C60 100 54 107 48 108C24 116 -24 116 -48 108C-54 107 -60 100 -56 90Z", "#35ad90",
        () => line(c, "M-34 78L-28 118M0 78V120M34 78L28 118", "#f6e9cf", 6), [0, 98, 62]);
    },
    hat: (c) => {
      dots(c, [[0, -111]], 13, "#fff4e6");
      cloth(c, CAP, "#cf4152", () => line(c, "M-80 -84L-60 -96L-40 -84L-20 -96L0 -84L20 -96L40 -84L60 -96L80 -84", "#fff4e6", 3.4), onHead);
      cloth(c, "M-78 -66C-78 -76 -70 -79 -62 -80C-30 -87 30 -87 62 -80C70 -79 78 -76 78 -66C78 -58 72 -57 66 -58C30 -66 -30 -66 -66 -58C-72 -57 -78 -58 -78 -66Z", "#fff4e6",
        () => line(c, "M-60 -84V-54M-45 -86V-56M-30 -87V-58M-15 -88V-60M0 -88V-60M15 -88V-60M30 -87V-58M45 -86V-56M60 -84V-54", "#e2d2bb", 2), onHead);
    },
  },
  cricket: {
    label: "Cricket", sleeve: "#2f86ea", pulse: "255 255 255",
    body: (c) => {
      cloth(c, STRAIGHT, "#2f86ea", () => {
        fill(c, "M-70 90L-46 100C-52 130 -48 160 -40 190H-70Z", "#ff9240");
        fill(c, "M70 90L46 100C52 130 48 160 40 190H70Z", "#ff9240");
        line(c, "M-34 158H34", "#ffffff", 3);
      });
      line(c, "M-26 91L0 108L26 91", "#ff9240", 6);
    },
    hat: (c) => {
      cloth(c, CAP, "#2f86ea", () => line(c, "M0 -108V-60M-34 -104C-42 -90 -44 -76 -44 -60M34 -104C42 -90 44 -76 44 -60", "#1f68c0", 2), onHead);
      cloth(c, "M-72 -64C-40 -80 40 -80 72 -64C80 -54 70 -49 60 -51C24 -61 -24 -61 -60 -51C-70 -49 -80 -54 -72 -64Z", "#ff9240", undefined, onHead);
      dots(c, [[0, -106]], 4, "#ff9240");
      dots(c, [[0, -87]], 8, "#ffffff");
      line(c, "M-5 -87H-2L0 -91L2 -83L4 -87H5", "#2f86ea", 1.6);
    },
  },
  hero: {
    label: "Superhero", sleeve: "#1fa596", pulse: "38 30 20",
    back: (c, time) => cape(c, time, "#e8583f", "#b93d2a"),
    body: (c) => {
      cloth(c, SNUG, "#1fa596", () => {
        line(c, "M-70 158H70", "#ffc857", 9);
        fill(c, "M-9 151H9V165H-9Z", "#fff0c2");
      });
      fill(c, "M-33 118L-20 106H20L33 118L0 151Z", "#ffc857");
      line(c, "M-48 97C-24 108 24 108 48 97", "#e8583f", 8);
    },
  },
  ironman: {
    label: "Iron Man", sleeve: "#c3202f", gloves: "#d8323f", ears: "#e9b44c",
    body: (c) => {
      cloth(c, SNUG, "#c3202f", () => {
        fill(c, "M-70 118L-40 126L-28 184H-70Z", "#e9b44c");
        fill(c, "M70 118L40 126L28 184H70Z", "#e9b44c");
        line(c, "M-44 98L-24 112L-34 148M44 98L24 112L34 148M-26 156H26M-20 168H20", "#7c0f1c", 2.4);
      });
      const light = c.createRadialGradient(0, 128, 0, 0, 128, 32);
      light.addColorStop(0, "rgb(170 235 255 / 0.95)");
      light.addColorStop(1, "rgb(90 190 255 / 0)");
      c.fillStyle = light;
      c.fillRect(-32, 96, 64, 64);
      dots(c, [[0, 128]], 14, "#33465c");
      dots(c, [[0, 128]], 11, "#8fe3ff");
      line(c, "M0 117V122M0 134V139M-11 128H-6M6 128H11M-8 120L-4 124M8 136L4 132M-8 136L-4 132M8 120L4 124", "#33465c", 2);
      dots(c, [[0, 128]], 5, "#ffffff");
    },
    helmet: (c, yaw) => {
      cloth(c, HEAD, "#c3202f", () => {
        line(c, "M-26 -84L-20 -62M26 -84L20 -62", "#7c0f1c", 2.4);
        c.translate(yaw * 11, 0);
        const plate = "M-58 -66H-22L-14 -58H14L22 -66H58C80 -58 90 -34 90 -4C90 32 76 58 50 66L36 72H-36L-50 66C-76 58 -90 32 -90 -4C-90 -34 -80 -58 -58 -66Z";
        fill(c, plate, "#f0bd55");
        line(c, plate, "#8a5a17", 2);
      }, [0, 0, 98]);
    },
  },
  captain: {
    label: "Captain", heldInFront: true, sleeve: "#2856b0", gloves: "#d8323f", ears: "#4f80d8",
    body: (c) => {
      cloth(c, SNUG, "#2856b0", () => {
        fill(c, "M-70 138H70V190H-70Z", "#f4f6fb");
        for (const x of [-48, -24, 0, 24, 48]) fill(c, `M${x - 6} 138H${x + 6}V190H${x - 6}Z`, "#cf2c3b");
        line(c, "M-70 160H70", "#6b4327", 9);
        fill(c, "M-8 154H8V166H-8Z", "#d9b566");
      });
      star(c, 0, 118, 17, "#ffffff");
    },
    helmet: (c) => cloth(c, HEAD, "#2856b0", () => {
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        fill(c, "M64 -40L96 -62L92 -50L100 -48L93 -38L100 -34L70 -26Z", "#f4f6fb");
        c.restore();
      }
    }, [0, 0, 98]),
    hat: (c) => line(c, "M-8 -60L0 -77L8 -60M-5 -66H5", "#ffffff", 4),
    held: (c) => {
      ([[36, "#cf2c3b"], [28, "#f4f6fb"], [20.5, "#cf2c3b"], [13.5, "#2856b0"]] as const)
        .forEach(([radius, color]) => dots(c, [[0, 0]], radius, color));
      star(c, 0, 0, 12, "#ffffff");
      const shine = c.createLinearGradient(-26, -26, 26, 26);
      shine.addColorStop(0, "rgb(255 255 255 / 0.4)");
      shine.addColorStop(0.45, "rgb(255 255 255 / 0)");
      shine.addColorStop(1, "rgb(4 8 24 / 0.4)");
      c.fillStyle = shine;
      c.beginPath();
      c.arc(0, 0, 36, 0, Math.PI * 2);
      c.fill();
    },
  },
  thor: {
    label: "Thor", sleeve: "#8b98ad",
    back: (c, time) => cape(c, time, "#c9283a", "#8f1626"),
    body: (c) => {
      cloth(c, STRAIGHT, "#36445e", () => {
        line(c, "M0 92V186M-30 92L-24 186M30 92L24 186", "#222d42", 2.4);
        line(c, "M-70 164H70", "#8a5a2c", 8);
        fill(c, "M-9 157H9V171H-9Z", "#e3b75a");
      });
      const plates: [number, number][] = [[-25, 112], [25, 112], [-23, 134], [23, 134]];
      dots(c, plates, 10, "#7d8ba3");
      dots(c, plates, 8, "#d3dce9");
      dots(c, plates.map(([x, y]) => [x - 2, y - 2]), 3, "#ffffff");
      dots(c, [[-45, 97], [45, 97]], 7, "#e3b75a");
    },
    hat: (c) => {
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        cloth(c, "M66 -52C70 -84 84 -104 108 -116C108 -106 106 -100 103 -95C109 -95 111 -94 113 -93C110 -85 106 -80 101 -76C106 -76 108 -75 109 -74C102 -60 86 -48 70 -44Z", "#f1f5fb",
          () => line(c, "M74 -56C80 -74 90 -88 103 -95M78 -52C86 -64 92 -70 101 -76", "#9aa9c0", 2), [88, -78, 50]);
        c.restore();
      }
      cloth(c, CAP, "#a9b6ca", () => line(c, "M0 -108V-60M-38 -104C-46 -90 -48 -76 -48 -60M38 -104C46 -90 48 -76 48 -60", "#75839b", 2.4), onHead);
      line(c, "M-73 -60C-40 -73 40 -73 73 -60", "#e3b75a", 7);
      dots(c, [[0, -70]], 6, "#e8505f");
    },
    held: (c) => {
      c.rotate(-0.32);
      line(c, "M0 26V-34", "#7a4a26", 8);
      line(c, "M-4 18L4 13M-4 8L4 3M-4 -14L4 -19", "#4f2e16", 2);
      cloth(c, "M-27 -62L-21 -67H21L27 -62V-37L21 -32H-21L-27 -37Z", "#a9b6ca",
        () => line(c, "M-18 -70V-30M18 -70V-30", "#75839b", 2.4), [0, -50, 34]);
    },
  },
  doom: {
    label: "Doom", sleeve: "#8794a8", gloves: "#a3b0c4", ears: "#3f7d4c",
    back: (c, time) => cape(c, time, "#2c6b3b", "#1a4726"),
    body: (c) => {
      cloth(c, FLARED, "#3b8a4c", () => {
        line(c, "M-26 100L-32 190M26 100L32 190M0 108V190", "#245c32", 2.4);
        line(c, "M-74 150C-30 158 30 158 74 150", "#6b4327", 10);
        fill(c, "M-11 146H11V164H-11Z", "#e3b75a");
        fill(c, "M-6 151H6V159H-6Z", "#6b4327");
      });
      line(c, "M-36 101C-18 118 18 118 36 101", "#e3b75a", 4);
      dots(c, [[-38, 100], [38, 100]], 10, "#b98a2e");
      dots(c, [[-38, 100], [38, 100]], 7.5, "#f0c766");
    },
    helmet: (c, yaw) => {
      cloth(c, "M0 -110C62 -108 110 -70 110 -4C110 40 96 70 66 84C30 92 -30 92 -66 84C-96 70 -110 40 -110 -4C-110 -70 -62 -108 0 -110Z", "#3b8a4c", () => {
        line(c, "M0 -112V-78M-60 -98C-84 -76 -98 -44 -100 -4M60 -98C84 -76 98 -44 100 -4", "#245c32", 2.6);
      }, [0, -10, 112]);
      c.save();
      c.translate(yaw * 10, 0);
      const mask = "M-30 -76H30C66 -74 92 -46 92 -6C92 34 70 66 40 74H-40C-70 66 -92 34 -92 -6C-92 -46 -66 -74 -30 -76Z";
      line(c, mask, "#173f22", 7);
      cloth(c, mask, "#a3b0c4", () => line(c, "M0 -78V-50M-60 -70L-48 -46M60 -70L48 -46M-94 6H-74M94 6H74M-56 72L-44 50M56 72L44 50", "#5f6c82", 2.4), [0, 0, 96]);
      dots(c, [[-30, -66], [30, -66], [-84, -18], [84, -18], [-82, 24], [82, 24], [-24, 66], [24, 66]], 3, "#e6edf7");
      c.restore();
    },
  },
} satisfies Record<string, Outfit>;

export type OutfitId = keyof typeof OUTFITS;
export const outfit = (id: OutfitId): Outfit => OUTFITS[id];

const KEY = "pulsar-outfit";

export function savedOutfit(): OutfitId {
  const id = localStorage.getItem(KEY);
  return id && Object.hasOwn(OUTFITS, id) ? (id as OutfitId) : "classic";
}
export const saveOutfit = (id: OutfitId) => localStorage.setItem(KEY, id);
