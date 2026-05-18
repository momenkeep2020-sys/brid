import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Platform,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const { width: SW, height: SH } = Dimensions.get("window");

const BIRD_X = SW * 0.28;
const BIRD_R = 22;
const BIRD_D = BIRD_R * 2;
const PIPE_W = 74;
const GAP_H = 170;
const GRAVITY = 0.54;
const FLAP_V = -11.5;
const PIPE_VX = 3.0;
const FLOOR_H = 88;
const SPAWN_INTERVAL = 2100;

type Status = "idle" | "playing" | "dead";

interface Pipe {
  id: number;
  x: number;
  gapY: number;
  scored: boolean;
}

export default function Game() {
  const insets = useSafeAreaInsets();

  const birdYRef = useRef(SH * 0.4);
  const birdVRef = useRef(0);
  const pipesRef = useRef<Pipe[]>([]);
  const scoreRef = useRef(0);
  const hsRef = useRef(0);
  const statusRef = useRef<Status>("idle");
  const rafRef = useRef(0);
  const lastTRef = useRef(0);
  const lastSpawnRef = useRef(0);
  const pipeIdRef = useRef(0);

  const [birdY, setBirdY] = useState(SH * 0.4);
  const [birdRot, setBirdRot] = useState(0);
  const [pipes, setPipes] = useState<Pipe[]>([]);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [status, setStatus] = useState<Status>("idle");

  useEffect(() => {
    AsyncStorage.getItem("flappy_hs").then((v) => {
      const n = v ? parseInt(v, 10) : 0;
      hsRef.current = n;
      setHighScore(n);
    });
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const die = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    statusRef.current = "dead";
    setStatus("dead");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    const s = scoreRef.current;
    if (s > hsRef.current) {
      hsRef.current = s;
      setHighScore(s);
      AsyncStorage.setItem("flappy_hs", s.toString());
    }
  }, []);

  const start = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    const startY = SH * 0.38;
    birdYRef.current = startY;
    birdVRef.current = FLAP_V;
    pipesRef.current = [];
    scoreRef.current = 0;
    lastTRef.current = 0;
    lastSpawnRef.current = 0;
    pipeIdRef.current = 0;
    statusRef.current = "playing";

    setBirdY(startY);
    setBirdRot(-20);
    setPipes([]);
    setScore(0);
    setStatus("playing");

    const topPad = Platform.OS === "web" ? 67 : insets.top;
    const floorY =
      SH - FLOOR_H - (Platform.OS === "web" ? 34 : insets.bottom);

    const now =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    lastSpawnRef.current = now - SPAWN_INTERVAL + 1200;

    const gameLoop = (t: number) => {
      if (statusRef.current !== "playing") return;

      const dt = lastTRef.current
        ? Math.min((t - lastTRef.current) / 16.67, 2.5)
        : 1;
      lastTRef.current = t;

      birdVRef.current += GRAVITY * dt;
      birdYRef.current += birdVRef.current * dt;

      if (birdYRef.current + BIRD_D >= floorY || birdYRef.current <= -topPad) {
        die();
        return;
      }

      let sc = scoreRef.current;
      const updated = pipesRef.current
        .map((p) => ({ ...p, x: p.x - PIPE_VX * dt }))
        .filter((p) => p.x > -(PIPE_W + 30));

      const bl = BIRD_X - BIRD_R + 7;
      const br = BIRD_X + BIRD_R - 7;
      const bt = birdYRef.current + 7;
      const bb = birdYRef.current + BIRD_D - 7;

      for (const p of updated) {
        if (!p.scored && p.x + PIPE_W < BIRD_X - BIRD_R) {
          p.scored = true;
          sc++;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        if (br > p.x + 5 && bl < p.x + PIPE_W - 5) {
          if (bt < p.gapY + 6 || bb > p.gapY + GAP_H - 6) {
            die();
            return;
          }
        }
      }

      if (t - lastSpawnRef.current >= SPAWN_INTERVAL) {
        const minGapY = topPad + 100;
        const maxGapY = floorY - GAP_H - 100;
        const gapY = Math.random() * (maxGapY - minGapY) + minGapY;
        updated.push({ id: pipeIdRef.current++, x: SW + 20, gapY, scored: false });
        lastSpawnRef.current = t;
      }

      pipesRef.current = updated;
      scoreRef.current = sc;

      setBirdY(birdYRef.current);
      setBirdRot(Math.max(-30, Math.min(85, birdVRef.current * 4.5)));
      setPipes([...updated]);
      setScore(sc);

      rafRef.current = requestAnimationFrame(gameLoop);
    };

    rafRef.current = requestAnimationFrame(gameLoop);
  }, [die, insets]);

  const tap = useCallback(() => {
    if (statusRef.current === "playing") {
      birdVRef.current = FLAP_V;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      start();
    }
  }, [start]);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const floorTop = SH - FLOOR_H - bottomPad;

  return (
    <TouchableWithoutFeedback onPress={tap} testID="game-touch">
      <View style={styles.root}>
        <StatusBar style="light" hidden={Platform.OS !== "web"} />

        <View style={[styles.skyTop, { height: SH * 0.55 }]} />
        <View
          style={[styles.skyBottom, { height: SH * 0.45, top: SH * 0.55 }]}
        />

        {pipes.map((p) => {
          const topPipeHeight = Math.max(0, p.gapY - topPad + 10);
          const botPipeTop = p.gapY + GAP_H + 28;
          const botPipeHeight = Math.max(0, floorTop - botPipeTop + 10);
          return (
            <React.Fragment key={p.id}>
              <View
                style={[
                  styles.pipe,
                  {
                    left: p.x,
                    top: topPad - 10,
                    height: topPipeHeight,
                    width: PIPE_W,
                  },
                ]}
              />
              <View
                style={[
                  styles.pipeCap,
                  { left: p.x - 7, top: p.gapY - 28, width: PIPE_W + 14, height: 28 },
                ]}
              />
              <View
                style={[
                  styles.pipeCap,
                  {
                    left: p.x - 7,
                    top: p.gapY + GAP_H,
                    width: PIPE_W + 14,
                    height: 28,
                  },
                ]}
              />
              <View
                style={[
                  styles.pipe,
                  {
                    left: p.x,
                    top: botPipeTop,
                    height: botPipeHeight,
                    width: PIPE_W,
                  },
                ]}
              />
            </React.Fragment>
          );
        })}

        <View
          style={[
            styles.bird,
            {
              top: birdY,
              left: BIRD_X - BIRD_R,
              transform: [{ rotate: `${birdRot}deg` }],
            },
          ]}
        >
          <View style={styles.birdBody} />
          <View style={styles.birdEye} />
          <View style={styles.birdPupil} />
          <View style={styles.birdBeak} />
          <View style={styles.birdWing} />
        </View>

        <View style={[styles.floor, { top: floorTop, height: FLOOR_H + bottomPad }]}>
          <View style={styles.floorGrass} />
        </View>

        {status === "playing" && (
          <Text style={[styles.scoreText, { top: topPad + 20 }]}>{score}</Text>
        )}

        {status === "idle" && (
          <View style={styles.overlay}>
            <Text style={styles.gameTitleA}>FLAPPY</Text>
            <Text style={styles.gameTitleB}>BIRD</Text>
            <View style={styles.birdPreview}>
              <View style={styles.birdPreviewBody} />
              <View style={styles.birdPreviewEye} />
              <View style={styles.birdPreviewBeak} />
            </View>
            <View style={styles.tapBtn}>
              <Text style={styles.tapBtnText}>TAP TO PLAY</Text>
            </View>
            {highScore > 0 && (
              <Text style={styles.hsLabel}>Best: {highScore}</Text>
            )}
          </View>
        )}

        {status === "dead" && (
          <View style={styles.overlay}>
            <Text style={styles.gameOverText}>GAME OVER</Text>
            <View style={styles.scoreCard}>
              <View style={styles.scoreRow}>
                <Text style={styles.scLabel}>SCORE</Text>
                <Text style={styles.scVal}>{score}</Text>
              </View>
              <View style={styles.scoreLine} />
              <View style={styles.scoreRow}>
                <Text style={styles.scLabel}>BEST</Text>
                <Text style={styles.scVal}>{highScore}</Text>
              </View>
              {score > 0 && score >= highScore && (
                <Text style={styles.newRecord}>NEW RECORD!</Text>
              )}
            </View>
            <View style={styles.tapBtn}>
              <Text style={styles.tapBtnText}>PLAY AGAIN</Text>
            </View>
          </View>
        )}
      </View>
    </TouchableWithoutFeedback>
  );
}

const SKY_TOP = "#5BA4CF";
const SKY_BOT = "#87CEEB";
const PIPE = "#4CAF50";
const PIPE_DARK = "#2E7D32";
const BIRD_Y = "#FFD700";
const BIRD_D2 = "#FFA000";
const BEAK = "#FF6D00";

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SKY_BOT, overflow: "hidden" },
  skyTop: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: SKY_TOP,
  },
  skyBottom: {
    position: "absolute",
    left: 0,
    right: 0,
    backgroundColor: SKY_BOT,
  },

  pipe: {
    position: "absolute",
    backgroundColor: PIPE,
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderColor: PIPE_DARK,
  },
  pipeCap: {
    position: "absolute",
    backgroundColor: PIPE,
    borderWidth: 3,
    borderColor: PIPE_DARK,
    borderRadius: 5,
  },

  bird: {
    position: "absolute",
    width: BIRD_D,
    height: BIRD_D,
  },
  birdBody: {
    position: "absolute",
    width: BIRD_D,
    height: BIRD_D,
    borderRadius: BIRD_R,
    backgroundColor: BIRD_Y,
    borderWidth: 2.5,
    borderColor: BIRD_D2,
  },
  birdEye: {
    position: "absolute",
    top: 6,
    right: 7,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: "#fff",
    borderWidth: 1.5,
    borderColor: "#333",
  },
  birdPupil: {
    position: "absolute",
    top: 9,
    right: 9,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#111",
  },
  birdBeak: {
    position: "absolute",
    right: -11,
    top: 17,
    width: 15,
    height: 10,
    backgroundColor: BEAK,
    borderTopRightRadius: 5,
    borderBottomRightRadius: 5,
  },
  birdWing: {
    position: "absolute",
    left: 3,
    top: 22,
    width: 18,
    height: 9,
    backgroundColor: BIRD_D2,
    borderRadius: 5,
  },

  floor: {
    position: "absolute",
    left: 0,
    right: 0,
    backgroundColor: "#C8A05A",
  },
  floorGrass: {
    height: 14,
    backgroundColor: "#7CB342",
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },

  scoreText: {
    position: "absolute",
    alignSelf: "center",
    fontSize: 60,
    fontWeight: "900",
    color: "#fff",
    textShadowColor: "rgba(0,0,0,0.75)",
    textShadowOffset: { width: 2, height: 3 },
    textShadowRadius: 6,
  },

  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.42)",
    paddingHorizontal: 32,
  },

  gameTitleA: {
    fontSize: 52,
    fontWeight: "900",
    color: "#FFD700",
    letterSpacing: 6,
    textShadowColor: "#000",
    textShadowOffset: { width: 3, height: 3 },
    textShadowRadius: 8,
    lineHeight: 58,
  },
  gameTitleB: {
    fontSize: 52,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: 6,
    textShadowColor: "#000",
    textShadowOffset: { width: 3, height: 3 },
    textShadowRadius: 8,
    lineHeight: 58,
    marginBottom: 12,
  },

  birdPreview: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: BIRD_Y,
    borderWidth: 3,
    borderColor: BIRD_D2,
    marginBottom: 32,
    marginTop: 16,
  },
  birdPreviewBody: {
    position: "absolute",
    inset: 0,
    borderRadius: 30,
    backgroundColor: BIRD_Y,
  } as any,
  birdPreviewEye: {
    position: "absolute",
    top: 13,
    right: 11,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: "#222",
  },
  birdPreviewBeak: {
    position: "absolute",
    right: -13,
    top: 22,
    width: 16,
    height: 11,
    backgroundColor: BEAK,
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
  },

  gameOverText: {
    fontSize: 40,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: 4,
    textShadowColor: "#000",
    textShadowOffset: { width: 2, height: 2 },
    textShadowRadius: 6,
    marginBottom: 24,
  },

  scoreCard: {
    backgroundColor: "rgba(255,255,255,0.18)",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.35)",
    padding: 22,
    width: 230,
    marginBottom: 28,
  },
  scoreRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 4,
  },
  scLabel: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 2,
  },
  scVal: {
    color: "#fff",
    fontSize: 34,
    fontWeight: "900",
  },
  scoreLine: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.3)",
    marginVertical: 10,
  },
  newRecord: {
    color: "#FFD700",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 2,
    textAlign: "center",
    marginTop: 10,
  },

  tapBtn: {
    backgroundColor: "#FFD700",
    borderRadius: 32,
    paddingVertical: 16,
    paddingHorizontal: 40,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowOffset: { width: 0, height: 5 },
    shadowRadius: 10,
    elevation: 10,
  },
  tapBtnText: {
    color: "#1a1a1a",
    fontSize: 17,
    fontWeight: "900",
    letterSpacing: 2,
  },

  hsLabel: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 15,
    fontWeight: "600",
    marginTop: 20,
  },
});
