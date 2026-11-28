import { spawn } from "child_process";
import fs from "fs";

async function run() {
  console.log("Launching Headless Chrome...");
  const chromeProcess = spawn(
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    [
      "--headless=new",
      "--remote-debugging-port=9333",
      "--user-data-dir=/tmp/chrome-test-profile",
      "--window-size=1280,720",
      "--autoplay-policy=no-user-gesture-required",
      "http://localhost:3000/",
    ],
    { stdio: "ignore" }
  );

  // Wait for remote debugging endpoint
  let pageTarget = null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 200));
    try {
      const res = await fetch("http://127.0.0.1:9333/json");
      const list = await res.json();
      pageTarget = list.find((t) => t.type === "page" && t.url.includes("localhost:3000"));
      if (pageTarget) break;
    } catch (e) {}
  }

  if (!pageTarget) {
    console.error("Could not find page target on port 9333");
    chromeProcess.kill();
    process.exit(1);
  }

  console.log("Connecting to CDP WebSocket:", pageTarget.webSocketDebuggerUrl);
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

  let msgId = 1;
  const pending = new Map();

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    }
  };

  await new Promise((resolve) => (ws.onopen = resolve));

  function sendCommand(method, params = {}) {
    return new Promise((resolve) => {
      const id = msgId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  // Enable Page and Runtime
  await sendCommand("Page.enable");
  await sendCommand("Runtime.enable");

  // Wait 1.5s for initial assets to load
  await new Promise((r) => setTimeout(r, 1500));

  console.log("Clicking Single Player button...");
  await sendCommand("Runtime.evaluate", {
    expression: `
      (function() {
        const btn = document.getElementById('menu-btn-singleplayer') || document.querySelector('button');
        if (btn) btn.click();
        return !!btn;
      })()
    `,
  });

  // Wait 2s for world to generate and spawn player
  await new Promise((r) => setTimeout(r, 2000));

  // Install frame profiler in page
  console.log("Starting active movement and frame profiling...");
  await sendCommand("Runtime.evaluate", {
    expression: `
      window.__frameDurations = [];
      window.__renderDurations = [];
      let lastTime = performance.now();
      window.__profilingActive = true;

      function profileFrame(now) {
        if (!window.__profilingActive) return;
        const delta = now - lastTime;
        lastTime = now;
        window.__frameDurations.push(delta);
        requestAnimationFrame(profileFrame);
      }
      requestAnimationFrame(profileFrame);
    `,
  });

  // Simulate holding 'd' key to walk east across chunks
  await sendCommand("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "d",
    code: "KeyD",
    windowsVirtualKeyCode: 68,
  });

  // Let player walk for 3 seconds (approx 180 frames)
  await new Promise((r) => setTimeout(r, 3000));

  // Release 'd' key
  await sendCommand("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "d",
    code: "KeyD",
    windowsVirtualKeyCode: 68,
  });

  // Stop profiling and gather metrics
  const evalResult = await sendCommand("Runtime.evaluate", {
    expression: `
      (function() {
        window.__profilingActive = false;
        const frames = window.__frameDurations.slice(5); // drop first 5 warm-up frames
        if (frames.length === 0) return { error: "No frames recorded" };

        const sum = frames.reduce((a, b) => a + b, 0);
        const avg = sum / frames.length;
        const fps = 1000 / avg;
        const min = Math.min(...frames);
        const max = Math.max(...frames);

        // Sort to get percentiles
        const sorted = [...frames].sort((a, b) => a - b);
        const p50 = sorted[Math.floor(sorted.length * 0.5)];
        const p95 = sorted[Math.floor(sorted.length * 0.95)];
        const p99 = sorted[Math.floor(sorted.length * 0.99)];

        // Count frames dropped (> 20ms or > 33ms)
        const droppedOver20ms = frames.filter(f => f > 20).length;
        const droppedOver33ms = frames.filter(f => f > 33).length;

        return {
          totalFrames: frames.length,
          avgFps: Math.round(fps * 10) / 10,
          avgFrameTimeMs: Math.round(avg * 100) / 100,
          minFrameTimeMs: Math.round(min * 100) / 100,
          maxFrameTimeMs: Math.round(max * 100) / 100,
          p50Ms: Math.round(p50 * 100) / 100,
          p95Ms: Math.round(p95 * 100) / 100,
          p99Ms: Math.round(p99 * 100) / 100,
          droppedOver20ms,
          droppedOver33ms
        };
      })()
    `,
    returnByValue: true,
  });

  console.log("\n================ PERFORMANCE PROFILE ================");
  const val = evalResult?.result?.value || evalResult?.value || evalResult;
  console.log(JSON.stringify(val, null, 2));
  console.log("=====================================================\n");

  // Capture screenshot during active gameplay
  const screenshot = await sendCommand("Page.captureScreenshot", {
    format: "png",
  });

  if (screenshot && screenshot.result && screenshot.result.data) {
    fs.writeFileSync(
      "screenshots/gameplay_smooth_60fps.png",
      Buffer.from(screenshot.result.data, "base64")
    );
    console.log("Saved screenshot to screenshots/gameplay_smooth_60fps.png");
  }

  ws.close();
  chromeProcess.kill();
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
