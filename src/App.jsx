import { useEffect, useRef, useState } from "react";
import "./App.css";
import { db } from "./firebase";
import {
  doc,
  updateDoc,
  increment,
  getDoc,
} from "firebase/firestore";

const HOLD_SECONDS = 6;
const STOP_DELAY_MS = 2000;

export default function App() {
  const [alarmTime, setAlarmTime] = useState("07:00");
  const [isArmed, setIsArmed] = useState(false);
  const [isRinging, setIsRinging] = useState(false);
  const [currentTime, setCurrentTime] = useState("");
  const [message, setMessage] = useState("未セット");
  const [nanoCount, setNanoCount] = useState(0);

  const [showHoldVideo, setShowHoldVideo] = useState(false);
  const [showFinishImage, setShowFinishImage] = useState(false);
  const [stopScheduled, setStopScheduled] = useState(false);
  const [showStopUi, setShowStopUi] = useState(false);
  const [isLastPhase, setIsLastPhase] = useState(false);

  const holdVideoRef = useRef(null);
  const alarmVideoRef = useRef(null);
  const lastVideoRef = useRef(null);

  const holdIntervalRef = useRef(null);
  const holdStartTimeRef = useRef(null);
  const stopDelayTimeoutRef = useRef(null);
  const activePointerIdRef = useRef(null);

  const hasTriggeredForThisSetRef = useRef(false);

  useEffect(() => {
    const update = () => {
      const now = new Date();
      const h = String(now.getHours()).padStart(2, "0");
      const m = String(now.getMinutes()).padStart(2, "0");
      const s = String(now.getSeconds()).padStart(2, "0");
      setCurrentTime(`${h}:${m}:${s}`);
    };

    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isArmed) return;

    const timer = setInterval(() => {
      const now = new Date();
      const h = String(now.getHours()).padStart(2, "0");
      const m = String(now.getMinutes()).padStart(2, "0");

      if (`${h}:${m}` === alarmTime && !hasTriggeredForThisSetRef.current) {
        hasTriggeredForThisSetRef.current = true;
        ringAlarm();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [isArmed, alarmTime]);

  useEffect(() => {
    const fetchCount = async () => {
      try {
        const snap = await getDoc(doc(db, "stats", "alarm"));
        if (snap.exists()) {
          setNanoCount(snap.data().nanoCount ?? 0);
        }
      } catch (error) {
        console.log("count fetch failed:", error);
      }
    };

    fetchCount();
  }, []);

  const clearHoldTimer = () => {
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  };

  const clearStopDelay = () => {
    if (stopDelayTimeoutRef.current) {
      clearTimeout(stopDelayTimeoutRef.current);
      stopDelayTimeoutRef.current = null;
    }
  };

  const resetHoldVideo = () => {
    if (!holdVideoRef.current) return;
    holdVideoRef.current.pause();
    holdVideoRef.current.currentTime = 0;
  };

  const resetAlarmVideo = () => {
    if (!alarmVideoRef.current) return;
    alarmVideoRef.current.pause();
    alarmVideoRef.current.currentTime = 0;
  };

  const resetLastVideo = () => {
    if (!lastVideoRef.current) return;
    lastVideoRef.current.pause();
    lastVideoRef.current.currentTime = 0;
  };

  const playHoldVideo = async () => {
    const v = holdVideoRef.current;
    if (!v) return;
    v.currentTime = 0;

    try {
      await v.play();
    } catch {}
  };

  const unlockLastVideo = async () => {
    const v = lastVideoRef.current;
    if (!v) return;

    try {
      await v.play();
      v.pause();
      v.currentTime = 0;
    } catch (error) {
      console.log("last video unlock failed:", error);
    }
  };

  const playAlarmVideo = async () => {
    const v = alarmVideoRef.current;
    if (!v) return;
    v.currentTime = 0;

    try {
      await v.play();
    } catch (error) {
      console.log("alarm video play failed:", error);
    }
  };

  const unlockAlarmVideo = async () => {
    const v = alarmVideoRef.current;
    if (!v) return;

    try {
      await v.play();
      v.pause();
      v.currentTime = 0;
    } catch (error) {
      console.log("alarm video unlock failed:", error);
    }
  };

  const handleAlarmEnded = async () => {
    const alarm = alarmVideoRef.current;
    if (alarm) {
      alarm.pause();
      alarm.currentTime = 0;
    }

    setIsLastPhase(true);

    const last = lastVideoRef.current;
    if (!last) return;

    last.currentTime = 0;

    try {
      await last.play();
    } catch (error) {
      console.log("last video play failed:", error);
    }
  };

  const setAlarm = async () => {
    clearHoldTimer();
    clearStopDelay();

    setIsArmed(true);
    setIsRinging(false);
    setShowHoldVideo(false);
    setShowFinishImage(false);
    setStopScheduled(false);
    setShowStopUi(false);

    activePointerIdRef.current = null;
    hasTriggeredForThisSetRef.current = false;

    resetHoldVideo();
    resetAlarmVideo();
    resetLastVideo();

    await unlockAlarmVideo();
    await unlockLastVideo();

    setMessage(`${alarmTime} にセット`);
  };

  const ringAlarm = async () => {
    if (isRinging) return;

    clearHoldTimer();
    clearStopDelay();

    setIsRinging(true);
    setIsArmed(false);
    setShowFinishImage(false);
    setShowHoldVideo(false);
    setStopScheduled(false);
    setShowStopUi(true);

    setIsLastPhase(false); // ←★これ追加
    resetLastVideo();

    setMessage("鳴っています");

    await playAlarmVideo();
  };

  const completeStop = async () => {
    setIsRinging(false);
    setShowFinishImage(true);
    setShowStopUi(true);

    resetAlarmVideo();
    resetLastVideo(); // ←これ追加

    try {
      const ref = doc(db, "stats", "alarm");

      await updateDoc(ref, {
        nanoCount: increment(1),
      });

      const snap = await getDoc(ref);
      if (snap.exists()) {
        setNanoCount(snap.data().nanoCount ?? 0); // ←ここも修正
      }
    } catch (error) {
      console.log("count update failed:", error);
    }

    setMessage("停止しました");
  };

  const scheduleStop = () => {
    setStopScheduled(true);
    stopDelayTimeoutRef.current = setTimeout(completeStop, STOP_DELAY_MS);
  };

  const startHold = async () => {
    setShowHoldVideo(true);

    await playHoldVideo();

    holdStartTimeRef.current = Date.now();

    holdIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartTimeRef.current;

      if (elapsed >= HOLD_SECONDS * 1000) {
        clearHoldTimer();
        scheduleStop();
      }
    }, 50);
  };

  const cancelHold = () => {
    clearHoldTimer();

    if (stopScheduled) return;

    setShowHoldVideo(false);
    resetHoldVideo();
  };

  const handleDown = async (e) => {
    e.preventDefault();

    if (!isRinging || stopScheduled) return;

    activePointerIdRef.current = e.pointerId;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    await startHold();
  };

  const handleUp = (e) => {
    if (activePointerIdRef.current !== e.pointerId) return;

    activePointerIdRef.current = null;
    cancelHold();
  };

  const handleCancel = () => {
    activePointerIdRef.current = null;
    cancelHold();
  };

  return (
    <div className="app">
      <div className="alarm-screen">
        <div className="top-panel">
          <p className="current-time">{currentTime}</p>

          <p className="execution-count">
            {/* みんなの処刑回数：<span className="count-number">{nanoCount}</span>回 */}
          </p>

          <input
            type="time"
            value={alarmTime}
            onChange={(e) => setAlarmTime(e.target.value)}
            className="time-input"
            disabled={isRinging}
          />

          <button
            onClick={setAlarm}
            className="set-btn"
            disabled={isRinging}
          >
            セット
          </button>

          <p>
            {showFinishImage
              ? "停止しました"
              : isRinging
              ? "鳴っています"
              : message}
          </p>
        </div>

        <div className="bottom-area">
          <div className="character-wrapper">
            <img
              src="/character_idle.png"
              className={`top-visual ${
                !isRinging && !showFinishImage ? "media-visible" : "media-hidden"
              }`}
              alt="character idle"
            />

            <video
              ref={alarmVideoRef}
              className={`top-visual finish-video ${
                isRinging && !isLastPhase ? "media-visible" : "media-hidden"
              }`}
              src="/nanoka_alarm.mp4"
              playsInline
              preload="auto"
              onEnded={handleAlarmEnded}
            />

            {/* ★追加：ラスト動画 */}
            <video
              ref={lastVideoRef}
              className={`top-visual finish-video ${
                isRinging && isLastPhase ? "media-visible" : "media-hidden"
              }`}
              src="/nanoka_last.mp4"
              playsInline
              preload="auto"
              loop
            />

            <img
              src="/nanoka_finish.png"
              className={`top-visual ${
                !isRinging && showFinishImage ? "media-visible" : "media-hidden"
              }`}
              alt="finish"
            />
          </div>
          
          {showStopUi && (
            <p className="between-message">
              {isRinging
                ? "早くボタンを押しましょう。姉に庇わせるのは可哀想です。"
                : "…なんて酷いことを。"}
            </p>
          )}

          {showStopUi && (
            <div className="stop-wrapper">
              <img
                src="/base.png"
                className={`stop-media ${
                  showHoldVideo ? "media-hidden" : "media-visible"
                }`}
                alt="base"
              />

              <video
                ref={holdVideoRef}
                className={`stop-media ${
                  showHoldVideo ? "media-visible" : "media-hidden"
                }`}
                src="/hold.mp4"
                playsInline
                muted
              />

              <button
                className="stop-btn"
                onPointerDown={handleDown}
                onPointerUp={handleUp}
                onPointerCancel={handleCancel}
              >
                <span className="sr-only">停止ボタン</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}