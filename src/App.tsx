import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Activity, AudioLines, BarChart3, BookOpen, CalendarDays, CheckSquare, Clock3, Home, Layers, Maximize2, Music2, Pause, Play, Plus, RotateCcw, Settings, Sun, Trash2, Target, CalendarCheck, Save, Bot, Send, Sparkles, GraduationCap, MessageCircle, Trash } from "lucide-react";
import "./App.css";
import { beginSpotifyLogin, finishSpotifyLogin, getSpotifyAccessToken, getSpotifyPlaylists } from "./spotifyAuth";
import CloudSync from "./CloudSync";

type Mode = "Pomodoro" | "Deep Focus" | "Long Focus" | "Custom";
type StudyEntry = {date:string;seconds:number;mode:string;startedAt:string;endedAt:string};
type DoubtMessage = {id:number;role:"user"|"assistant";text:string;subject:string};
type TestQuestion = {question:string;options:string[];correctAnswer:number;explanation:string};
const presets: Record<Mode, number> = { Pomodoro: 25, "Deep Focus": 50, "Long Focus": 90, Custom: 60 };

function toEmbedUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (!["open.spotify.com", "www.open.spotify.com"].includes(url.hostname)) return "";
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length < 2 || !["playlist", "track", "album", "episode", "show"].includes(parts[0])) return "";
    return `https://open.spotify.com/embed/${parts[0]}/${parts[1]}?utm_source=generator&theme=0`;
  } catch { return ""; }
}

function App() {
  const [page, setPage] = useState("Home");
  const [showWelcome, setShowWelcome] = useState(true);
  const [testFiles,setTestFiles] = useState<File[]>([]);
  const [testPaper,setTestPaper] = useState<TestQuestion[]>([]);
  const [testAnswers,setTestAnswers] = useState<Record<number,number>>({});
  const [testBusy,setTestBusy] = useState(false);
  const [testError,setTestError] = useState("");
  const [testResult,setTestResult] = useState<{score:number;percentage:number;grade:string;performance:string;compliment:string}|null>(null);
  const [doubtSubject, setDoubtSubject] = useState("Computer Networks");
  const [doubtInput, setDoubtInput] = useState("");
  const [doubtMessages, setDoubtMessages] = useState<DoubtMessage[]>([]);
  const [doubtThinking, setDoubtThinking] = useState(false);
  const [localNow, setLocalNow] = useState(() => new Date());
  const [planDate, setPlanDate] = useState(new Date().toISOString().slice(0,10));
  const [planText, setPlanText] = useState("");
  const [plans, setPlans] = useState<{date:string,text:string}[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear(),new Date().getMonth(),1));
  const [taskDate, setTaskDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [dataLoaded, setDataLoaded] = useState(false);
  const [mode, setMode] = useState<Mode>("Pomodoro");
  const [minutes, setMinutes] = useState(() => { const value = Number(new URLSearchParams(window.location.search).get("minutes")); return Number.isFinite(value) && value >= 1 && value <= 1440 ? Math.floor(value) : 25; });
  const [remaining, setRemaining] = useState(() => { const value = Number(new URLSearchParams(window.location.search).get("minutes")); return Number.isFinite(value) && value >= 1 && value <= 1440 ? Math.floor(value) * 60 : 1500; });
  const [running, setRunning] = useState(false);
  const [timerCompleted, setTimerCompleted] = useState(false);
  const [repeatTimer, setRepeatTimer] = useState(() => new URLSearchParams(window.location.search).get("repeat") === "true");
  const [dndMode, setDndMode] = useState(false);
  const [mobilePlatform, setMobilePlatform] = useState<"Android" | "iPhone">("Android");
  const [selectedMobileApps, setSelectedMobileApps] = useState<string[]>(["Instagram","WhatsApp","Facebook","Snapchat","YouTube","Telegram","Discord"]);
  const mobileApps = ["Instagram","WhatsApp","Facebook","Snapchat","YouTube","Telegram","Discord","X","TikTok","Reddit","Messenger"];
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(() => "Notification" in window ? Notification.permission : "denied");
  const [customHours, setCustomHours] = useState("1");
  const [customMinutes, setCustomMinutes] = useState("0");
  const [customDuration, setCustomDuration] = useState(60);
  const [studyLog, setStudyLog] = useState<StudyEntry[]>([]);
  const [spotifyLink, setSpotifyLink] = useState("");
  const [spotifySignedIn, setSpotifySignedIn] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState("");
  const [spotifyPlaylists, setSpotifyPlaylists] = useState<{id:string;name:string;images?:{url:string}[];tracks?:{total:number};owner?:{display_name:string}}[]>([]);
  const [spotifyStatus, setSpotifyStatus] = useState("");
  const ambient = true;
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState("");
  const [brightness, setBrightness] = useState(62);
  const [audioColour, setAudioColour] = useState({ hue: 190, hue2: 218, hue3: 270, energy: 0.12 });
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioIntervalRef = useRef<number | null>(null);
  const [tasks, setTasks] = useState<string[]>([]);
  const [newTask, setNewTask] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [fullScreen, setFullScreen] = useState(false);
  const embedUrl = useMemo(() => toEmbedUrl(spotifyLink), [spotifyLink]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = await finishSpotifyLogin() || await getSpotifyAccessToken();
        if (!token || cancelled) return;
        setSpotifySignedIn(true);
        setSpotifyStatus("Loading your playlists…");
        const items = await getSpotifyPlaylists(token);
        if (!cancelled) {
          setSpotifyPlaylists(items);
          setSpotifyStatus(items.length ? "" : "No playlists were found in this Spotify account.");
        }
      } catch (error) {
        if (!cancelled) {
          setSpotifySignedIn(false);
          setSpotifyStatus(error instanceof Error ? error.message : "Spotify sign-in failed.");
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!showWelcome) return;
    const introTimer = window.setTimeout(() => setShowWelcome(false), 2200);
    return () => window.clearTimeout(introTimer);
  }, [showWelcome]);

  useEffect(() => {
    const updateClock = () => setLocalNow(new Date());
    updateClock();
    const clockId = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(clockId);
  }, []);

  useEffect(() => {
    if (!running) return;
    let startedAt = Date.now();
    let initialRemaining = remaining;
    let deadline = startedAt + initialRemaining * 1000;
    let loggedSeconds = 0;
    let notified = false;
    const id = window.setInterval(() => {
      const nowMs = Date.now();
      const secondsLeft = Math.max(0, Math.ceil((deadline - nowMs) / 1000));
      const elapsed = Math.min(initialRemaining, Math.floor((nowMs - startedAt) / 1000));
      const delta = elapsed - loggedSeconds;
      setRemaining(secondsLeft);
      // Batch study-log updates to reduce React renders and local-storage writes.
      if (delta >= 5 || secondsLeft === 0) {
        loggedSeconds = elapsed;
        const now = new Date(nowMs);
        const date = now.toLocaleDateString("en-CA");
        setStudyLog(old => {
          const last = old[old.length - 1];
          if (last && last.date === date && last.mode === mode && last.endedAt === "ACTIVE") {
            return [...old.slice(0,-1), {...last,seconds:last.seconds+delta,endedAt:"ACTIVE"}];
          }
          return [...old,{date,seconds:delta,mode,startedAt:new Date(nowMs-delta*1000).toISOString(),endedAt:"ACTIVE"}];
        });
      }
      if (secondsLeft === 0) {
        if (!notified && !dndMode && "Notification" in window && Notification.permission === "granted") {
          notified = true;
          new Notification("Study session complete", {body:"Your focus session has finished. Take a short break!"});
        }
        if (repeatTimer) {
          startedAt = nowMs;
          initialRemaining = minutes * 60;
          deadline = nowMs + initialRemaining * 1000;
          loggedSeconds = 0;
          notified = false;
          setRemaining(initialRemaining);
        } else {
          setTimerCompleted(true);
          setRunning(false);
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [running,dndMode,mode,repeatTimer,minutes]);

  useEffect(() => {
    if (!fullScreen) return;
    const leaveFocusView = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullScreen(false);
    };
    window.addEventListener("keydown", leaveFocusView);
    return () => window.removeEventListener("keydown", leaveFocusView);
  }, [fullScreen]);

  useEffect(() => {
    document.title = running ? `${String(Math.floor(remaining / 60)).padStart(2,"0")}:${String(remaining % 60).padStart(2,"0")} · MindWave` : "MindWave";
  }, [remaining, running]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("study-space-data");
      if (saved) {
        const data = JSON.parse(saved);
        const starterTasks = ["Study AADA – Module 3","DBMS – Revision","Project – Model Training","Research Paper – Reading","Gym"];
        const starterNote = "Check model comparison results\nUpdate literature review (2024–2026)\nPrepare PPT – Zeroth Review";
        if (Array.isArray(data.tasks)) setTasks(data.tasks.length === starterTasks.length && starterTasks.every(task => data.tasks.includes(task)) ? [] : data.tasks);
        if (Array.isArray(data.done)) setDone(data.done.filter((task:string) => !starterTasks.includes(task)));
        if (data.note === starterNote) data.note = "";
        const today = new Date().toLocaleDateString("en-CA");
        const savedTaskDate = typeof data.taskDate === "string" ? data.taskDate : today;
        if (savedTaskDate !== today && Array.isArray(data.tasks) && Array.isArray(data.done)) {
          const completedTasks = (data.tasks as string[]).filter(task => (data.done as string[]).includes(task) && !starterTasks.includes(task));
          setTasks(completedTasks);
          setDone(completedTasks);
        }
        setTaskDate(today);
        if (typeof data.note === "string") setNote(data.note);
        if (Array.isArray(data.plans)) setPlans(data.plans);
        if (typeof data.spotifyLink === "string") setSpotifyLink(data.spotifyLink);
        if (typeof data.brightness === "number") setBrightness(data.brightness);
        if (typeof data.customDuration === "number") { setCustomDuration(data.customDuration); setCustomHours(String(Math.floor(data.customDuration/60))); setCustomMinutes(String(data.customDuration%60)); }
        if (typeof data.dndMode === "boolean") setDndMode(data.dndMode);
        if (Array.isArray(data.selectedMobileApps)) setSelectedMobileApps(data.selectedMobileApps.filter((x:string)=>typeof x==="string"));
        if (Array.isArray(data.studyLog)) setStudyLog(data.studyLog);
        if (["Pomodoro","Deep Focus","Long Focus","Custom"].includes(data.mode)) setMode(data.mode);
        const urlMinutes = Number(new URLSearchParams(window.location.search).get("minutes"));
        if (Number.isFinite(urlMinutes) && urlMinutes >= 1 && urlMinutes <= 1440) {
          setMinutes(Math.floor(urlMinutes));
          setRemaining(Math.floor(urlMinutes) * 60);
          setRunning(false);
        } else {
          if (typeof data.minutes === "number" && data.minutes > 0) setMinutes(data.minutes);
          if (typeof data.remaining === "number" && data.remaining >= 0) setRemaining(data.remaining);
        }
        if (typeof data.selectedPlaylistId === "string") setSelectedPlaylistId(data.selectedPlaylistId);
        if (Array.isArray(data.testPaper)) setTestPaper(data.testPaper);
        if (data.testAnswers && typeof data.testAnswers === "object") setTestAnswers(data.testAnswers);
        if (data.testResult && typeof data.testResult === "object") setTestResult(data.testResult);
      }
    } catch { /* Ignore invalid local browser data and use defaults. */ }
    setDataLoaded(true);
  }, []);

  // Persist user work locally on this device. A running timer is restored paused after relaunch.
  useEffect(() => {
    if (!dataLoaded) return;
    try {
      localStorage.setItem("study-space-data", JSON.stringify({
        tasks,done,taskDate,note,plans,spotifyLink,brightness,studyLog,customDuration,dndMode,
        selectedMobileApps,mode,minutes,remaining,selectedPlaylistId,testPaper,testAnswers,testResult
      }));
    } catch {
      setTestError("Some changes could not be saved in this browser. Free up browser storage and try again.");
    }
  }, [dataLoaded,tasks,done,taskDate,note,plans,spotifyLink,brightness,studyLog,customDuration,dndMode,selectedMobileApps,mode,minutes,remaining,selectedPlaylistId,testPaper,testAnswers,testResult]);

  const isAndroidDevice = /Android/i.test(navigator.userAgent);
  useEffect(() => () => {
    if (audioIntervalRef.current !== null) window.clearInterval(audioIntervalRef.current);
    audioStreamRef.current?.getTracks().forEach(track => track.stop());
    void audioContextRef.current?.close();
  }, []);
  // Android uses microphone capture; desktop uses direct shared-tab audio.
  const toggleLights = async () => {
    if (micActive) {
      if (audioIntervalRef.current !== null) window.clearInterval(audioIntervalRef.current);
      audioIntervalRef.current = null;
      audioStreamRef.current?.getTracks().forEach(track => track.stop());
      audioStreamRef.current = null;
      void audioContextRef.current?.close();
      audioContextRef.current = null;
      setMicActive(false);
      setAudioColour({hue:190,hue2:218,hue3:270,energy:0.12});
      return;
    }
    let stream: MediaStream | null = null;
    try {
      if (isAndroidDevice) {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone capture is unavailable. Open MindWave in Chrome and allow microphone access.");
        stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
      } else {
        if (!navigator.mediaDevices?.getDisplayMedia) throw new Error("Tab-audio capture needs the latest Chrome or Edge on desktop.");
        stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});
        stream.getVideoTracks().forEach(track => track.stop());
        if (!stream.getAudioTracks().length) {
          stream.getTracks().forEach(track => track.stop());
          throw new Error("No tab audio was shared. Select the Spotify tab and enable “Share tab audio” in Chrome's sharing prompt.");
        }
      }
      const AudioContextClass = window.AudioContext || (window as typeof window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
      if (!AudioContextClass) throw new Error("Audio analysis is not supported in this browser.");
      const context = new AudioContextClass();
      await context.resume();
      const analyser = context.createAnalyser();
      // Keep microphone analysis lightweight on tablets: fewer FFT bins and fewer React updates.
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.16;
      context.createMediaStreamSource(stream).connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);
      let smoothedEnergy = 0;
      audioStreamRef.current = stream;
      audioContextRef.current = context;
      setMicError("");
      setMicActive(true);
      audioIntervalRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(bins);
        const band = (from:number,to:number) => {
          let sum=0; for(let i=from;i<to;i++) sum+=bins[i]||0;
          return sum/Math.max(1,to-from)/255;
        };
        const bass=band(1,10), mids=band(10,45), highs=band(45,120);
        // Fast attack and slower release keep beat response immediate without React re-rendering.
        const rawEnergy=Math.min(1,(bass*.68+mids*.23+highs*.09)*4.8);
        smoothedEnergy = rawEnergy > smoothedEnergy ? smoothedEnergy*.18+rawEnergy*.82 : smoothedEnergy*.58+rawEnergy*.42;
        const energy=Math.min(1,Math.pow(smoothedEnergy,.62));
        const root=document.querySelector<HTMLElement>(".study-app");
        if(root){
          root.style.setProperty("--music-hue",String(Math.round(92+bass*82)));
          root.style.setProperty("--music-hue-2",String(Math.round(138+mids*62)));
          root.style.setProperty("--music-hue-3",String(Math.round(178+highs*52)));
          root.style.setProperty("--music-energy",energy.toFixed(3));
          root.style.setProperty("--music-flash",Math.max(energy,rawEnergy>.48?1:0).toFixed(3));
        }
      },50);
      const stopTracks=()=>{if(audioIntervalRef.current!==null)window.clearInterval(audioIntervalRef.current);audioIntervalRef.current=null;stream?.getTracks().forEach(track=>track.stop());void context.close();audioStreamRef.current=null;audioContextRef.current=null;setMicActive(false);setAudioColour({hue:190,hue2:218,hue3:270,energy:0.12});};
      stream.getAudioTracks().forEach(track=>track.addEventListener("ended",stopTracks,{once:true}));
    } catch(error) {
      stream?.getTracks().forEach(track=>track.stop());
      setMicActive(false);
      setMicError(error instanceof Error?error.message:"Could not start music sync. Allow microphone access and try again.");
    }
  };
  const setPreset = (next: Mode) => { const duration = next === "Custom" ? customDuration : presets[next]; setMode(next); setMinutes(duration); setRemaining(duration*60); setRunning(false); setTimerCompleted(false); };
  const enableNotifications = async () => {
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
  };
  const setCustomPreset = () => {
    const total = Math.max(1,Math.min(24*60,Number(customHours||0)*60+Number(customMinutes||0)));
    setCustomDuration(total); setMode("Custom"); setMinutes(total); setRemaining(total*60); setRunning(false); setTimerCompleted(false);
  };
  const formatDuration = (seconds:number) => {
    const h=Math.floor(seconds/3600),m=Math.floor((seconds%3600)/60),s=seconds%60;
    return h ? `${h}h ${m}m ${s}s` : m ? `${m}m ${s}s` : `${s}s`;
  };
  const todayKey = localNow.toLocaleDateString("en-CA");
  const todaySeconds = studyLog.filter(x=>x.date===todayKey).reduce((n,x)=>n+x.seconds,0);
  const weekStart = new Date(localNow); weekStart.setDate(localNow.getDate()-6); weekStart.setHours(0,0,0,0);
  const weekSeconds = studyLog.filter(x=>new Date(x.date)>=weekStart).reduce((n,x)=>n+x.seconds,0);
  const totalSeconds = studyLog.reduce((n,x)=>n+x.seconds,0);
  const activeDays = new Set(studyLog.filter(x=>x.seconds>0).map(x=>x.date)).size;
  const reset = () => {setRemaining(minutes*60);setRunning(false);setTimerCompleted(false);};
  const addTask = () => {const value=newTask.trim();if(value){setTasks(old=>[...old,value]);setNewTask("");}};
  const askDoubt = async () => {
    const question = doubtInput.trim();
    if (!question || doubtThinking) return;
    const history = [...doubtMessages, {id:Date.now(),role:"user" as const,text:question,subject:"General"}];
    setDoubtMessages(history);
    setDoubtInput("");
    setDoubtThinking(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({messages:history.slice(-8).map(({role,text})=>({role,text}))}),
        signal: AbortSignal.timeout(45000)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Gemini request failed.");
      setDoubtMessages(old=>[...old,{id:Date.now()+1,role:"assistant",text:data.answer,subject:"Gemini"}]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not reach Gemini. Check that the local AI server is running.";
      setDoubtMessages(old=>[...old,{id:Date.now()+1,role:"assistant",text:"I couldn't answer that just now. "+message,subject:"Connection issue"}]);
    } finally {
      setDoubtThinking(false);
    }
  };
  const readImage = (file:File) => new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error(`Could not read ${file.name}`));reader.readAsDataURL(file);});
  const generateTest = async () => {
    if (!testFiles.length || testBusy) return;
    setTestBusy(true);setTestError("");setTestPaper([]);setTestAnswers({});setTestResult(null);
    try {
      const files=await Promise.all(testFiles.map(readImage));
      const response=await fetch("/api/self-test/generate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({files}),signal:AbortSignal.timeout(120000)});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not generate the question paper.");
      if(!Array.isArray(data.questions)||data.questions.length!==10)throw new Error("The AI returned an incomplete paper. Please try again.");
      setTestPaper(data.questions);setPage("Self Test");
    } catch(error){setTestError(error instanceof Error?error.message:"Something went wrong. Please try again.");} finally{setTestBusy(false);}
  };
  const submitTest = () => {
    const score=testPaper.reduce((sum,q,i)=>sum+(testAnswers[i]===q.correctAnswer?1:0),0);
    const percentage=Math.round(score/testPaper.length*100);
    const grade=percentage>=90?"A+":percentage>=80?"A":percentage>=70?"B":percentage>=60?"C":percentage>=50?"D":"Needs Improvement";
    const performance=percentage>=90?"Outstanding mastery":percentage>=80?"Excellent understanding":percentage>=70?"Good understanding":percentage>=60?"Satisfactory progress":percentage>=50?"Developing understanding":"More revision will help";
    const compliment=percentage>=90?"Brilliant work! Your preparation is really paying off — keep setting the bar high.":percentage>=80?"Great job! You have a strong grasp of this material. A little more practice can take you even further.":percentage>=70?"Well done! You have a good foundation. Keep practising and you’ll make that next grade.":percentage>=60?"Good effort! You’re making progress. Review the tricky areas and give it another try.":percentage>=50?"You’re on your way! Every attempt teaches you something. Revise steadily and try again.":"Don’t be discouraged. This is a starting point, not a limit. Review the explanations, strengthen the basics, and try again.";
    setTestResult({score,percentage,grade,performance,compliment});
  };
  const clock = `${String(Math.floor(remaining/60)).padStart(2,"0")}:${String(remaining%60).padStart(2,"0")}`;
  const totalStudiedLabel = formatDuration(totalSeconds);
  const todaySessions = studyLog.filter(x=>x.date===todayKey && x.seconds>0);
  const recentSessions = [...studyLog].filter(x=>x.seconds>0).reverse().slice(0,12);
  const completed = done.length;
  const monthStart = new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1);
  const calendarDays = new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,0).getDate();
  const calendarCells = [...Array(monthStart.getDay()).fill(null),...Array.from({length:calendarDays},(_,i)=>i+1)];
  const plannedDates = new Set(plans.map(plan=>plan.date));
  const selectedDayPlans = plans.filter(plan=>plan.date===planDate);
  useEffect(() => {
    if (!dataLoaded || taskDate === todayKey) return;
    setTasks(old => old.filter(task => done.includes(task)));
    setDone(old => old.filter(task => tasks.includes(task)));
    setTaskDate(todayKey);
  }, [todayKey,dataLoaded]);
  const cloudData = useMemo(() => ({
    tasks,done,taskDate,note,plans,spotifyLink,brightness,studyLog,customDuration,dndMode,
    selectedMobileApps,mode,minutes,remaining,selectedPlaylistId,testPaper,testAnswers,testResult
  }), [tasks,done,taskDate,note,plans,spotifyLink,brightness,studyLog,customDuration,dndMode,selectedMobileApps,mode,minutes,remaining,selectedPlaylistId,testPaper,testAnswers,testResult]);
  const restoreCloudData = (data: Record<string, unknown>) => {
    if (Array.isArray(data.tasks)) setTasks(data.tasks as string[]);
    if (Array.isArray(data.done)) setDone(data.done as string[]);
    if (typeof data.note === "string") setNote(data.note);
    if (Array.isArray(data.plans)) setPlans(data.plans as {date:string;text:string}[]);
    if (typeof data.spotifyLink === "string") setSpotifyLink(data.spotifyLink);
    if (typeof data.brightness === "number") setBrightness(data.brightness);
    if (typeof data.customDuration === "number") { setCustomDuration(data.customDuration); setCustomHours(String(Math.floor(data.customDuration/60))); setCustomMinutes(String(data.customDuration%60)); }
    if (typeof data.dndMode === "boolean") setDndMode(data.dndMode);
    if (Array.isArray(data.selectedMobileApps)) setSelectedMobileApps(data.selectedMobileApps as string[]);
    if (Array.isArray(data.studyLog)) setStudyLog(data.studyLog as StudyEntry[]);
    if (["Pomodoro","Deep Focus","Long Focus","Custom"].includes(String(data.mode))) setMode(data.mode as Mode);
    if (typeof data.minutes === "number") setMinutes(data.minutes);
    if (typeof data.remaining === "number") setRemaining(data.remaining);
    if (typeof data.selectedPlaylistId === "string") setSelectedPlaylistId(data.selectedPlaylistId);
    if (Array.isArray(data.testPaper)) setTestPaper(data.testPaper as TestQuestion[]);
    if (data.testAnswers && typeof data.testAnswers === "object") setTestAnswers(data.testAnswers as Record<number,number>);
    if (data.testResult && typeof data.testResult === "object") setTestResult(data.testResult as {score:number;percentage:number;grade:string;performance:string;compliment:string});
    setRunning(false);
  };

  return <main className={`study-app ${ambient?"lights-on":"lights-off"} ${fullScreen?"timer-fullscreen":""}`} style={{"--glow":brightness/100,"--music-hue":audioColour.hue,"--music-hue-2":audioColour.hue2,"--music-hue-3":audioColour.hue3,"--music-energy":audioColour.energy} as CSSProperties}>
    {showWelcome && <section className="welcome-screen" aria-label="Welcome to MindWave"><div className="welcome-orbit welcome-orbit-one"/><div className="welcome-orbit welcome-orbit-two"/><div className="welcome-glow welcome-glow-a"/><div className="welcome-glow welcome-glow-b"/><div className="welcome-content"><div className="welcome-mark"><AudioLines size={34}/><span/></div><p className="welcome-kicker">YOUR PERSONAL FOCUS UNIVERSE</p><h1>Welcome to <span>MindWave</span></h1><p className="welcome-tagline">where music meets learning <span>🎶</span></p><div className="welcome-wave"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div><small>Find your rhythm. Focus on what matters.</small></div><div className="welcome-bottom">MINDWAVE <span>·</span> FOCUS · FLOW · GROW</div></section>}
    <div className="wave-field"><div className="wave wave-a"/><div className="wave wave-b"/><div className="wave wave-c"/></div>
    <aside className="sidebar">
      <div className="side-logo"><Layers size={30}/></div>
      {[[Home,"Home"],[Clock3,"Timer"],[GraduationCap,"Self Test"],[CheckSquare,"Tasks"],[BookOpen,"Notes"],[CalendarDays,"Planner"],[BarChart3,"Analytics"],[Settings,"Settings"]].map(([Icon,label]:any)=><button key={label} className={page===label?"nav-item active":"nav-item"} onClick={()=>setPage(label)}><Icon size={22}/><span>{label}</span></button>)}
      <div className="side-bottom"><Sun size={18}/></div>
    </aside>
    <div className="app-content">
      <header className="topbar"><div className="brand"><div className="brand-mark"><AudioLines size={22}/></div><div><b>MindWave</b><span>Where music meets learning</span></div></div><div className="top-right"><div><b>{localNow.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"})}</b><span>{localNow.toLocaleDateString([], {weekday:"short",month:"short",day:"numeric",year:"numeric"})} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</span></div></div><CloudSync data={cloudData} onRestore={restoreCloudData}/></header>
      <section className="dashboard">
      {<div style={{display:page==="Home"?"":"none"}}><>
        <section className="main-grid">
          <article className="glass spotify-card">
            <div className="card-title"><span className="spotify-brand">●</span><b>Spotify</b><a href="https://open.spotify.com" target="_blank" rel="noreferrer">↗</a></div>
            {!spotifySignedIn ? <div className="spotify-signin"><p className="spotify-label">Connect Spotify to browse your playlists, or paste a public Spotify link below to play it here.</p><button className="spotify-signin-button" onClick={()=>beginSpotifyLogin().catch(error=>setSpotifyStatus(error instanceof Error?error.message:"Could not start Spotify sign-in."))}>Connect Spotify ↗</button></div> : <div className="spotify-playlist-picker"><label htmlFor="spotify-playlists">Your playlists</label><select id="spotify-playlists" value={selectedPlaylistId} onChange={e=>{setSelectedPlaylistId(e.target.value);setSpotifyLink(e.target.value ? `https://open.spotify.com/playlist/${e.target.value}` : "");}}><option value="">Choose a playlist…</option>{spotifyPlaylists.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></div>}
            <div className="spotify-link-entry"><label htmlFor="spotify-link">Spotify playlist, album or track link</label><input id="spotify-link" type="url" value={spotifyLink} onChange={e=>setSpotifyLink(e.target.value)} placeholder="https://open.spotify.com/playlist/…"/></div>
            {embedUrl && !timerCompleted ? <div className="spotify-home-player"><iframe title="Spotify player" src={embedUrl} loading="eager" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" allowFullScreen/></div> : <div className="track-art"><div className="art-disc"><Music2 size={32}/></div><div><b>Your Spotify player</b><span>Choose a playlist or paste a Spotify link</span></div></div>}
            <div className="playlist-label"><Music2 size={14}/> Playlists</div><div className="playlist-chips">{spotifyPlaylists.slice(0,4).map(item=><button key={item.id} className={selectedPlaylistId===item.id?"selected":""} onClick={()=>{setSelectedPlaylistId(item.id);setSpotifyLink(`https://open.spotify.com/playlist/${item.id}`);}}>{item.name}</button>)}</div>
            <p className="tiny-note">{spotifyStatus || (spotifySignedIn ? `Showing ${spotifyPlaylists.length} playlists from your Spotify account.` : "Connect Spotify to load your personal playlists.")}</p>
          </article>

          <section className="center-stage">
            <div className="mode-tabs">{(["Pomodoro","Deep Focus","Long Focus","Custom"] as Mode[]).map(item=><button key={item} className={mode===item?"chosen":""} onClick={()=>setPreset(item)}>{item}{item==="Custom"?` · ${customDuration}m`:""}</button>)}</div>
            <article className="timer-card glass">
              <div className="spotlight-fixture" aria-hidden="true">
                <svg className="torch-hero" viewBox="0 0 320 300" role="img" aria-label="Realistic black metal flashlight shining down">
                  <defs>
                    <linearGradient id="torchBarrel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#050709"/><stop offset=".12" stopColor="#626b72"/><stop offset=".22" stopColor="#161c21"/><stop offset=".48" stopColor="#303940"/><stop offset=".72" stopColor="#080c0f"/><stop offset=".9" stopColor="#7d878e"/><stop offset="1" stopColor="#090c0f"/></linearGradient>
                    <linearGradient id="torchHeadMetal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#89939a"/><stop offset=".16" stopColor="#252d33"/><stop offset=".48" stopColor="#080c10"/><stop offset=".8" stopColor="#48525a"/><stop offset="1" stopColor="#11171c"/></linearGradient>
                    <linearGradient id="torchBezel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#d5dce0"/><stop offset=".18" stopColor="#424c54"/><stop offset=".42" stopColor="#0a0e12"/><stop offset=".72" stopColor="#8d989f"/><stop offset="1" stopColor="#151b20"/></linearGradient>
                    <radialGradient id="torchReflector" cx=".5" cy=".43" r=".6"><stop offset="0" stopColor="#fff"/><stop offset=".14" stopColor="#f8fcff"/><stop offset=".3" stopColor="#dce8ee"/><stop offset=".57" stopColor="#81939d"/><stop offset=".84" stopColor="#303c44"/><stop offset="1" stopColor="#0a1015"/></radialGradient>
                    <linearGradient id="torchGlass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".9"/><stop offset=".38" stopColor="#dceaf2" stopOpacity=".25"/><stop offset="1" stopColor="#fff" stopOpacity=".04"/></linearGradient>
                  </defs>
                  <ellipse cx="160" cy="282" rx="104" ry="10" fill="#fff" opacity=".07"/>
                  {/* machined aluminium barrel and textured grip */}
                  <path d="M119 16 Q160 5 201 16 L207 178 Q203 201 185 207 L135 207 Q117 201 113 178Z" fill="url(#torchBarrel)" stroke="#7e8991" strokeWidth="3"/>
                  <path d="M126 28 Q160 17 194 28 M126 169 Q160 181 194 169" fill="none" stroke="#d3dbe0" strokeWidth="2" opacity=".42"/>
                  {Array.from({length:9},(_,i)=><path key={i} d={`M118 ${48+i*12} Q160 ${57+i*12} 202 ${48+i*12}`} fill="none" stroke={i%2?"#080b0e":"#87929a"} strokeWidth={i%2?4:1.5} opacity={i%2?.9:.42}/>)}
                  <rect x="142" y="112" width="36" height="24" rx="8" fill="#080c0f" stroke="#8b969d" strokeWidth="2"/>
                  <rect x="148" y="118" width="24" height="12" rx="5" fill="#25313a" stroke="#aab5bc" strokeWidth="1"/>
                  <circle cx="160" cy="124" r="3" fill="#c6d2d9"/>
                  <path d="M117 180 Q105 184 92 198 L73 221 Q66 234 78 245 Q160 267 242 245 Q254 234 247 221 L228 198 Q215 184 203 180Z" fill="url(#torchHeadMetal)" stroke="#929da5" strokeWidth="3"/>
                  <path d="M91 207 Q160 229 229 207 M77 231 Q160 255 243 231" fill="none" stroke="#c4cdd3" strokeWidth="2" opacity=".52"/>
                  {/* oversized scalloped tactical bezel */}
                  <path d="M69 222 Q160 194 251 222 L264 250 Q263 267 245 273 Q160 296 75 273 Q57 267 56 250Z" fill="url(#torchBezel)" stroke="#b4bec5" strokeWidth="4"/>
                  <ellipse cx="160" cy="250" rx="91" ry="29" fill="#05090c" stroke="#d5dde2" strokeWidth="4"/>
                  <ellipse cx="160" cy="249" rx="78" ry="22" fill="url(#torchReflector)" stroke="#6f7d86" strokeWidth="3"/>
                  <ellipse cx="160" cy="247" rx="64" ry="16" fill="url(#torchGlass)" stroke="#f5fbff" strokeWidth="2" className="torch-lens"/>
                  <ellipse cx="160" cy="247" rx="35" ry="9" fill="#fff" opacity=".78"/>
                  <circle cx="160" cy="247" r="6" fill="#fff"/>
                  <path d="M77 239 Q160 263 243 239" fill="none" stroke="#fff" strokeWidth="1.5" opacity=".55"/>
                </svg>
                <svg className="lamp-beam-art" viewBox="0 0 1000 600" preserveAspectRatio="none">
                  <path className="lamp-beam-shape" d="M 478 104 Q 500 112 522 104 L 850 600 L 150 600 Z"/>
                </svg>
              </div>
              <div className="ocean-wave-layer ocean-wave-one" aria-hidden="true"/>
              <div className="ocean-wave-layer ocean-wave-two" aria-hidden="true"/>
              <div className="ocean-wave-layer ocean-wave-three" aria-hidden="true"/>
              <div className="session-caption"><span>◈</span> {timerCompleted?"STUDY SESSION COMPLETE":mode==="Custom"?`Custom Focus · ${minutes} min`:`Focus Session ${completed+1} / 4`} <i>{timerCompleted?"DONE":running?"LIVE":"READY"}</i><span className={micActive?"audio-sync-indicator active":"audio-sync-indicator"}><b/>{micActive?(isAndroidDevice?"MIC MUSIC SYNC ON":"TAB AUDIO SYNC ON"):(isAndroidDevice?"ENABLE MIC TO SYNC":"SHARE TAB AUDIO TO SYNC")}</span></div>
              <div className="timer-display">{clock}</div>
              {timerCompleted&&<p className="timer-complete-message" role="status">Your study session is complete. Spotify has been stopped — take a well-earned break!</p>}
              <div className="timer-bars">{Array.from({length:42},(_,i)=><i key={i} style={{height:`${8+((i*17+Math.floor((1-audioColour.energy)*9))%48)}px`}}/>)}</div>
            </article>
            <div className="timer-buttons"><button onClick={reset} title="Reset"><RotateCcw size={21}/></button><button className="main-play" onClick={()=>{if(remaining===0)setRemaining(minutes*60);setTimerCompleted(false);setRunning(v=>!v)}}>{running?<Pause size={26}/>:<Play size={27} fill="currentColor"/>}</button><button className={repeatTimer?"repeat-button active":"repeat-button"} onClick={()=>setRepeatTimer(v=>!v)} title="Repeat countdown">Repeat</button><button onClick={()=>setPreset(mode==="Pomodoro"?"Deep Focus":mode==="Deep Focus"?"Long Focus":"Pomodoro")} title="Next mode"><Play size={20}/></button><button className="expand-button" onClick={()=>setFullScreen(v=>!v)} title="Expand"><Maximize2 size={17}/></button></div>
          </section>

          <aside className="right-column">
            <article className="glass tasks-card"><div className="card-title"><CheckSquare size={20}/><b>Today's Tasks</b><button onClick={()=>document.getElementById("new-task")?.focus()}><Plus size={22}/></button></div><div className="task-list">{tasks.map((task,i)=><label className={done.includes(task)?"task-row task-complete":"task-row"} key={task+i}><input type="checkbox" checked={done.includes(task)} onChange={e=>setDone(old=>e.target.checked?[...old,task]:old.filter(x=>x!==task))}/><span>{task}</span><small>{i===1?"1 h":i===2?"2 h":i===3?"1 h":i===4?"1 h":""}</small></label>)}</div><div className="add-task"><input id="new-task" value={newTask} onChange={e=>setNewTask(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")addTask()}} placeholder="Add task..."/><button onClick={addTask}><Plus size={16}/></button></div></article>
          </aside>
        </section>

        <section className="bottom-grid">
          <article className="glass bottom-card session-plan"><div className="card-title"><Layers size={19}/><b>Session Plan</b><span className="right-arrow">›</span></div><div className="plan-options">{(["Pomodoro","Deep Focus","Long Focus"] as Mode[]).map((item,i)=><button key={item} className={mode===item?"selected":""} onClick={()=>setPreset(item)}><b>{[ "25 / 5","50 / 10","90 / 15"][i]}</b><span>{item}</span></button>)}</div></article>
          <article className="glass bottom-card progress-card"><div className="card-title"><Activity size={19}/><b>Today's Progress</b></div><div className="progress-content"><div><b>{formatDuration(todaySeconds)}</b><span>Studied today</span></div><div className="progress-ring"><b>{Math.round(completed/Math.max(1,tasks.length)*100)}%</b></div></div></article>
          <article className="glass bottom-card ambient-card"><div className="card-title"><AudioLines size={19}/><b>{isAndroidDevice?"Music Sync (microphone)":"Music Sync (Spotify tab audio)"}</b><button className={micActive?"switch on":"switch"} onClick={toggleLights}><i/></button></div><div className="light-modes"><button className="active" onClick={()=>setBrightness(62)}>Music Reactive</button><button onClick={()=>setBrightness(25)}>Calm</button><button onClick={()=>setBrightness(45)}>Breathe</button></div><div className="intensity"><span><Sun size={15}/> Intensity</span><input type="range" min="10" max="100" value={brightness} onChange={e=>setBrightness(Number(e.target.value))}/></div><p className="tiny-note">{micActive?(isAndroidDevice?"Microphone is listening for music":"Spotify tab audio is driving the lights"):(isAndroidDevice?"Play music through the tablet speakers, then enable microphone sync":"Select your Spotify tab and enable Share tab audio")}</p>{micError&&<p className="mic-error">{micError}</p>}</article>
          <article className="glass bottom-card stats-card"><div className="card-title"><BarChart3 size={19}/><b>Study Stats</b></div><div className="stats"><div><b>🔥</b><strong>5</strong><span>Day Streak</span></div><div><b>◎</b><strong>14 h</strong><span>This Week</span></div><div><b>▦</b><strong>56 h</strong><span>This Month</span></div></div></article>
          <article className="glass bottom-card ambient-card"><div className="card-title"><span>🔕</span><b>Do Not Disturb</b><button className={dndMode?"switch on":"switch"} onClick={()=>setDndMode(v=>!v)}><i/></button></div><p className="tiny-note">{dndMode?"DND is on · Study Space alerts are silenced.":"DND is off · Timer completion alerts are allowed."}</p><button className="outline-feature" onClick={enableNotifications} disabled={notificationPermission==="granted"}>{notificationPermission==="granted"?"Notifications allowed":notificationPermission==="denied"?"Blocked in browser":"Allow notifications"}</button></article>
        </section>
      </></div>}
      {page==="__DoubtsRemoved" && <section className="feature-page doubts-page"><div className="feature-heading"><p className="eyebrow">STUDY SPACE · AI DOUBT SOLVER</p><h1>What can I help you understand?</h1><p>One place for every subject. Ask anything and explore concepts, examples and exam questions.</p></div><div className="doubts-layout"><aside className="glass doubts-subjects"><div className="doubts-panel-title"><GraduationCap size={19}/><b>Choose subject</b></div>{["Computer Networks","Data Structures","DBMS","Algorithms","Machine Learning","Artificial Intelligence","Mathematics","Operating Systems","Other"].map(subject=><button key={subject} className={doubtSubject===subject?"doubt-subject active":"doubt-subject"} onClick={()=>setDoubtSubject(subject)}>{subject}<span>›</span></button>)}<div className="doubts-side-tip"><Sparkles size={16}/><span>Tip: Include the topic and what part you find confusing.</span></div></aside><div className="glass doubts-chat"><div className="doubts-chat-head"><div className="doubts-bot-icon"><Bot size={22}/></div><div><b>Study Space AI Tutor</b><span><i/> Gemini AI tutor · all subjects</span></div><button title="Clear conversation" onClick={()=>setDoubtMessages([])}><Trash size={17}/></button></div><div className="doubts-chat-body">{doubtMessages.length===0?<div className="doubts-welcome"><div className="doubts-welcome-icon"><Sparkles size={28}/></div><h2>What are you learning today?</h2><p>Ask anything across your subjects. I’ll explain it step by step.</p><div className="doubt-suggestions">{["Explain this concept in simple terms","Give me an exam-style answer","Show a step-by-step example","Quiz me on this topic"].map(prompt=><button key={prompt} onClick={()=>setDoubtInput(prompt)}><MessageCircle size={15}/>{prompt}</button>)}</div></div>:doubtMessages.map(message=><div className={message.role==="user"?"doubt-message user":"doubt-message assistant"} key={message.id}>{message.role==="assistant"&&<div className="message-avatar"><Bot size={17}/></div>}<div className="message-content"><small>{message.role==="user"?"YOU":`STUDY SPACE AI · ${message.subject.toUpperCase()}`}</small><p>{message.text}</p></div></div>)}{doubtThinking&&<div className="doubt-message assistant"><div className="message-avatar"><Bot size={17}/></div><div className="message-content"><small>GEMINI IS THINKING</small><p>Preparing your explanation…</p></div></div>}</div><div className="doubts-composer"><div className="doubts-composer-meta"><span>ASK ANYTHING</span><span className="offline-pill">GEMINI AI</span></div><div className="doubts-input-row"><textarea value={doubtInput} onChange={e=>setDoubtInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();askDoubt();}}} placeholder="Ask any subject doubt..." rows={2}/><button className="primary-feature" onClick={askDoubt} disabled={!doubtInput.trim()||doubtThinking}><Send size={17}/> {doubtThinking?"Thinking…":"Ask"}</button></div><p>Enter to send · Shift + Enter for a new line · Powered by Google Gemini</p></div></div></div><p className="feature-tip">Your questions are sent to Google Gemini through your local backend. Keep your API key private.</p></section>}
      {page==="Self Test" && <section className="feature-page self-test-page"><div className="feature-heading"><p className="eyebrow">STUDY SPACE · PERSONAL PRACTICE</p><h1>Self Test</h1><p>Upload photos of your notes, textbook pages or study material. Gemini will build a question paper from what you share.</p></div>
        {testPaper.length===0?<div className="feature-card glass self-test-upload"><div className="self-test-upload-icon"><GraduationCap size={30}/></div><h2>Turn your study material into a test</h2><p>Choose 1–5 PDFs or clear images. PDFs are read directly; images should be sharp and uncropped.</p><label className="self-test-drop"><input type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.pdf" multiple onChange={e=>{const files=Array.from(e.target.files||[]).slice(0,5);setTestFiles(files);setTestError("");}}/><span>＋</span><b>Choose PDFs or study images</b><small>PDF, JPG, PNG or WebP · up to 5 files</small></label>{testFiles.length>0&&<div className="self-test-files">{testFiles.map((file,i)=><div key={file.name+i}><span>▧</span><b>{file.name}</b><small>{(file.size/1024/1024).toFixed(1)} MB</small><button onClick={()=>setTestFiles(old=>old.filter((_,n)=>n!==i))}>×</button></div>)}</div>}<button className="primary-feature self-test-generate" disabled={!testFiles.length||testBusy} onClick={generateTest}><Sparkles size={17}/>{testBusy?"Reading your material and creating questions…":"Generate my question paper"}</button>{testError&&<p className="self-test-error">{testError}</p>}<p className="feature-tip">Your PDFs and images are sent to your local Study Space backend and processed by Google Gemini to create the paper.</p></div>:<><div className="self-test-paper-head"><div><span className="eyebrow">YOUR GENERATED PAPER</span><h2>Knowledge check</h2><p>10 multiple-choice questions · 1 mark each · No negative marking</p></div><button className="outline-feature" onClick={()=>{setTestPaper([]);setTestAnswers({});setTestResult(null);setTestError("");}}>New paper</button></div>{testResult&&<div className="feature-card glass self-test-result"><span className="eyebrow">YOUR RESULT</span><div className="self-test-score">{testResult.percentage}%</div><h2>Grade: {testResult.grade}</h2><p><b>{testResult.score} / {testPaper.length}</b> marks · {testResult.performance}</p><div className="self-test-meter"><i style={{width:testResult.percentage+"%"}}/></div><p className="self-test-compliment">{testResult.compliment}</p></div>}<div className="self-test-questions">{testPaper.map((q,i)=><article className="feature-card glass self-test-question" key={i}><div className="self-test-question-title"><span>QUESTION {String(i+1).padStart(2,"0")}</span><small>1 MARK</small></div><h3>{q.question}</h3><div className="self-test-options">{q.options.map((option,j)=><label className={testResult?(j===q.correctAnswer?"answer-correct":testAnswers[i]===j?"answer-wrong":""):(testAnswers[i]===j?"option-selected":"")} key={j}><input type="radio" name={"question-"+i} checked={testAnswers[i]===j} disabled={!!testResult} onChange={()=>setTestAnswers(old=>({...old,[i]:j}))}/><span>{String.fromCharCode(65+j)}.</span>{option}</label>)}</div>{testResult&&<p className="self-test-explanation"><b>Correct answer: {String.fromCharCode(65+q.correctAnswer)}.</b> {q.explanation}</p>}</article>)}</div>{!testResult&&<button className="primary-feature self-test-submit" disabled={Object.keys(testAnswers).length!==testPaper.length} onClick={submitTest}>Submit answers & see my grade</button>}</>}
      </section>}
      {page==="Timer" && <section className="feature-page"><div className="feature-heading"><p className="eyebrow">STAY IN THE FLOW</p><h1>Focus timer</h1><p>Choose a session and protect your attention.</p></div><div className="mode-tabs">{(["Pomodoro","Deep Focus","Long Focus","Custom"] as Mode[]).map(item=><button key={item} className={mode===item?"chosen":""} onClick={()=>setPreset(item)}>{item}{item==="Custom"?` · ${customDuration}m`:""}</button>)}</div><div className="custom-timer glass"><div><b>Custom study time</b><span>Set your own focus duration</span></div><label>Hours<input type="number" min="0" max="23" value={customHours} onChange={e=>setCustomHours(e.target.value)}/></label><label>Minutes<input type="number" min="0" max="59" value={customMinutes} onChange={e=>setCustomMinutes(e.target.value)}/></label><button className="primary-feature" onClick={setCustomPreset}>Set custom timer</button></div><article className="timer-card glass"><div className="session-caption">{timerCompleted?"STUDY SESSION COMPLETE":`${mode} session ${mode==="Custom"?"· Your duration":""}`}</div><div className="timer-display">{clock}</div>{timerCompleted&&<p className="timer-complete-message" role="status">Your study session is complete. Spotify has been stopped — take a well-earned break!</p>}<div className="timer-bars">{Array.from({length:42},(_,i)=><i key={i} style={{height:`${8+((i*17)%48)}px`}}/>)}</div></article><div className="feature-actions"><button onClick={reset}><RotateCcw size={17}/> Reset</button><button className="primary-feature" onClick={()=>{if(remaining===0)setRemaining(minutes*60);setTimerCompleted(false);setRunning(v=>!v)}}>{running?<Pause size={18}/>:<Play size={18}/>} {running?"Pause":"Start"} session</button></div><p className="feature-tip">Your selected custom duration also appears on the Home timer.</p></section>}
      {page==="Tasks" && <section className="feature-page"><div className="feature-heading"><p className="eyebrow">PLAN YOUR WORK</p><h1>Today's tasks</h1><p>{completed} of {tasks.length} tasks completed</p></div><div className="feature-card glass"><div className="task-list large-task-list">{tasks.map((task,i)=><div className="task-row" key={task+i}><input type="checkbox" checked={done.includes(task)} onChange={e=>setDone(old=>e.target.checked?[...old,task]:old.filter(x=>x!==task))}/><span>{task}</span><button className="delete-task" title="Remove task" onClick={()=>{setTasks(old=>old.filter((_,n)=>n!==i));setDone(old=>old.filter(x=>x!==task));}}><Trash2 size={16}/></button></div>)}</div><div className="add-task feature-add"><input value={newTask} onChange={e=>setNewTask(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")addTask()}} placeholder="Add a task and press Enter"/><button onClick={addTask}><Plus size={18}/></button></div></div></section>}
      {page==="Notes" && <section className="feature-page"><div className="feature-heading"><p className="eyebrow">CAPTURE YOUR IDEAS</p><h1>Study notes</h1><p>Your notes are saved automatically.</p></div><div className="notes-workspace"><div className="feature-card glass notes-editor"><div className="card-title"><BookOpen size={20}/><b>Quick notes</b><span className="saved-label"><Save size={14}/> Auto-saved</span></div><textarea className="large-notes" value={note} onChange={e=>setNote(e.target.value)} placeholder="Write your notes, formulas, ideas and reminders..."/></div><aside className="glass notes-mini-timer"><div className="card-title"><Clock3 size={19}/><b>Focus timer</b></div><span className="mini-mode">{mode} session</span><strong>{clock}</strong><div className="mini-timer-actions"><button onClick={reset}><RotateCcw size={15}/></button><button className="primary-feature" onClick={()=>{if(remaining===0)setRemaining(minutes*60);setTimerCompleted(false);setRunning(v=>!v)}}>{running?<Pause size={16}/>:<Play size={16}/>} {running?"Pause":"Start"}</button></div><p className="tiny-note">Studied today: {formatDuration(todaySeconds)}</p></aside></div></section>}
      {page==="Planner" && <section className="feature-page"><div className="feature-heading"><p className="eyebrow">MAKE TIME FOR WHAT MATTERS</p><h1>Study planner</h1><p>Use the calendar to schedule sessions and track your study days.</p></div><div className="planner-layout"><article className="feature-card glass planner-calendar"><div className="planner-calendar-head"><button onClick={()=>setCalendarMonth(new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()-1,1))}>‹</button><h2>{calendarMonth.toLocaleDateString([], {month:"long",year:"numeric"})}</h2><button onClick={()=>setCalendarMonth(new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,1))}>›</button></div><div className="calendar-weekdays">{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(day=><span key={day}>{day}</span>)}</div><div className="calendar-grid">{calendarCells.map((day,index)=>{if(day===null)return <span className="calendar-empty" key={"blank"+index}/>;const dateKey=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),day).toLocaleDateString("en-CA");const isToday=dateKey===todayKey;const selected=dateKey===planDate;return <button key={dateKey} className={["calendar-day",isToday?"today":"",selected?"selected":"",plannedDates.has(dateKey)?"has-plan":""].join(" ")} onClick={()=>setPlanDate(dateKey)}>{day}{plannedDates.has(dateKey)&&<i/>}</button>;})}</div><button className="calendar-today" onClick={()=>{setCalendarMonth(new Date(localNow.getFullYear(),localNow.getMonth(),1));setPlanDate(todayKey);}}>Jump to today</button></article><article className="feature-card glass planner-form"><div className="planner-selected-date"><CalendarCheck size={19}/><b>{new Date(planDate+"T12:00:00").toLocaleDateString([], {weekday:"long",month:"long",day:"numeric",year:"numeric"})}</b></div><label>Plan date<input type="date" value={planDate} onChange={e=>setPlanDate(e.target.value)}/></label><label>What do you want to work on?<textarea value={planText} onChange={e=>setPlanText(e.target.value)} placeholder="Example: Revise DBMS normalization and solve 15 questions"/></label><button className="primary-feature" onClick={()=>{if(planText.trim()){setPlans(old=>[...old,{date:planDate,text:planText.trim()}]);setPlanText("");}}}><Plus size={17}/> Add to planner</button><div className="plan-list"><h3>Sessions on this day</h3>{selectedDayPlans.length===0?<p className="empty-state">No sessions planned for this date yet.</p>:selectedDayPlans.map((p,i)=><div className="plan-entry" key={p.date+p.text+i}><CalendarCheck size={18}/><div><b>{p.date}</b><span>{p.text}</span></div><button onClick={()=>setPlans(old=>old.filter((_,n)=>n!==plans.indexOf(p)))}><Trash2 size={15}/></button></div>)}</div><div className="plan-list planner-all"><h3>All scheduled sessions</h3>{plans.length===0?<p className="empty-state">Your planned study sessions will appear here.</p>:plans.map((p,i)=><div className="plan-entry" key={p.date+p.text+i}><CalendarCheck size={18}/><div><b>{p.date}</b><span>{p.text}</span></div><button onClick={()=>setPlans(old=>old.filter((_,n)=>n!==i))}><Trash2 size={15}/></button></div>)}</div></article></div></section>}
      {page==="Analytics" && <section className="feature-page"><div className="feature-heading"><p className="eyebrow">YOUR CONSISTENCY AT A GLANCE</p><h1>Study analytics</h1><p>Actual focus time recorded while your study timer is running.</p></div><div className="analytics-grid"><article className="glass metric-card"><Clock3/><span>Studied today</span><b>{formatDuration(todaySeconds)}</b><small>{todaySessions.length} recorded focus blocks</small></article><article className="glass metric-card"><Activity/><span>Last 7 days</span><b>{formatDuration(weekSeconds)}</b><small>Rolling 7-day total</small></article><article className="glass metric-card"><Target/><span>All-time study</span><b>{totalStudiedLabel}</b><small>{activeDays} active study days</small></article><article className="glass metric-card"><CheckSquare/><span>Task completion</span><b>{Math.round(completed/Math.max(1,tasks.length)*100)}%</b><small>{completed} completed out of {tasks.length}</small></article><article className="glass metric-card"><Clock3/><span>Current countdown</span><b>{clock}</b><small>{running?"Timer is running": "Timer is paused"}</small></article><article className="glass metric-card"><Layers/><span>Current timer</span><b>{mode}</b><small>{minutes} minute target</small></article></div><div className="feature-card glass"><h2>Today's study breakdown</h2>{todaySessions.length===0?<p className="empty-state">No study time recorded today yet. Start the focus timer to begin tracking.</p>:todaySessions.map((entry,i)=><div className="analytics-row" key={entry.startedAt+i}><span>{entry.mode}</span><b>{formatDuration(entry.seconds)}</b><small>{entry.startedAt?new Date(entry.startedAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"Study block"}</small></div>)}</div><div className="feature-card glass"><h2>Recent study activity</h2>{recentSessions.length===0?<p className="empty-state">Your completed and ongoing study blocks will appear here.</p>:recentSessions.map((entry,i)=><div className="analytics-row" key={entry.startedAt+i}><span>{new Date(entry.date+"T12:00:00").toLocaleDateString([],{weekday:"short",month:"short",day:"numeric"})} · {entry.mode}</span><b>{formatDuration(entry.seconds)}</b><small>{entry.endedAt==="ACTIVE"?"Tracked timer activity":new Date(entry.endedAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</small></div>)}</div></section>}
      {page==="Settings" && <section className="feature-page"><div className="feature-heading"><p className="eyebrow">MAKE YOUR SPACE YOURS</p><h1>Settings</h1><p>Adjust your focus environment.</p></div><div className="feature-card glass mobile-dnd-card"><div className="mobile-dnd-heading"><div><span className="eyebrow">MOBILE FOCUS BRIDGE</span><h2>Silence distracting apps</h2><p>Choose the apps you want muted during a study session. Your choices are saved on this PC.</p></div><span className="mobile-dnd-icon">◉</span></div><div className="platform-picker"><button className={mobilePlatform==="Android"?"selected":""} onClick={()=>setMobilePlatform("Android")}>Android</button><button className={mobilePlatform==="iPhone"?"selected":""} onClick={()=>setMobilePlatform("iPhone")}>iPhone</button></div><div className="mobile-app-grid">{mobileApps.map(app=><label className={selectedMobileApps.includes(app)?"mobile-app selected":"mobile-app"} key={app}><input type="checkbox" checked={selectedMobileApps.includes(app)} onChange={e=>setSelectedMobileApps(old=>e.target.checked?[...old,app]:old.filter(x=>x!==app))}/><span>{app}</span><i>{selectedMobileApps.includes(app)?"Mute":"Allow"}</i></label>)}</div><div className="mobile-dnd-footer"><span>{selectedMobileApps.length} apps selected to silence</span><button className="primary-feature" disabled>Preferences saved automatically</button></div><p className="feature-tip">{mobilePlatform==="Android"?"Android companion app will request Android Do Not Disturb access from you before activating system DND. Android applies system-level rules; it cannot independently mute only arbitrary selected apps unless supported by your phone's DND settings.":"iPhone companion will guide you to configure an Apple Focus and its allowed/silenced apps. iOS requires you to activate and authorize Focus; third-party apps cannot freely change other apps' notification settings."}</p><p className="feature-tip">Mobile DND connection: not connected yet · This selector saves your preferences but does not silence phone notifications until the companion app is installed and paired.</p></div><div className="feature-card glass settings-list"><div><div><b>{isAndroidDevice?"Microphone music sync":"Spotify tab-audio music sync"}</b><span>{isAndroidDevice?"Allow microphone access and play music through the tablet speakers. Headphones may not be detected.":"Select your Spotify browser tab and share its audio so the lights react directly to playback."}</span></div><button className={micActive?"switch on":"switch"} onClick={toggleLights}><i/></button></div><div><div><b>Ambient light intensity</b><span>Adjust the strength of the reactive background.</span></div><input type="range" min="10" max="100" value={brightness} onChange={e=>setBrightness(Number(e.target.value))}/></div><div><div><b>Do Not Disturb</b><span>Silence Study Space notifications while you focus. DND does not change Windows notification settings.</span></div><button className={dndMode?"switch on":"switch"} onClick={()=>setDndMode(v=>!v)}><i/></button></div><div><div><b>Browser notifications</b><span>{notificationPermission==="granted"?"Allowed · You can turn off alerts with DND.":notificationPermission==="denied"?"Blocked by browser settings. Change permission in Chrome site settings.":"Allow Study Space to notify you when a focus session ends."}</span></div><button className="outline-feature" onClick={enableNotifications} disabled={notificationPermission==="granted"}>{notificationPermission==="granted"?"Allowed":notificationPermission==="denied"?"Blocked":"Enable"}</button></div><div><div><b>Reset timer</b><span>Return the selected focus session to its starting time.</span></div><button className="outline-feature" onClick={reset}><RotateCcw size={15}/> Reset</button></div><p className="feature-tip">{isAndroidDevice?"Microphone audio is processed locally in your browser for visual effects.":"Shared tab audio is processed locally in your browser for visual effects."}</p></div></section>}
      </section>
      <footer>MINDWAVE <span>FOCUS DEEPLY · TAKE BREAKS · KEEP GROWING</span></footer>
    </div>
  </main>;
}
export default App;
