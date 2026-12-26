import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { commands } from "vitest/browser";

/**
 * A phone's card page and the camera a body asks for (docs/live-prototype-security.md, "Camera and microphone"). The
 * phones keep every rule of the desktop's, where a card that loads its own frame again, as a Restart button does, ends its
 * capture: the document that had the pictures is gone. The phone's own card page (`cardHost.ts`) mounts the body here
 * beside a stand-in for the phone's native code, over a drawn picture in the camera's place.
 */

const BODY = `<p role="status">Waiting</p><script>
  navigator.mediaDevices.getUserMedia({ video: true }).then(
    () => { document.querySelector("[role=status]").textContent = "Playing"; },
    (error) => { document.querySelector("[role=status]").textContent = error.name; },
  );
</script>`;

type View = { asking: unknown; on: { opening: boolean } | null };
let view: View;
let camera: MediaStreamTrack;

beforeEach(async () => {
  view = { asking: null, on: null };
  document.body.replaceChildren();
  const canvas = document.createElement("canvas");
  canvas.getContext("2d")?.fillRect(0, 0, 10, 10);
  const stream = canvas.captureStream(10);
  camera = stream.getVideoTracks()[0] as MediaStreamTrack;
  vi.spyOn(navigator.mediaDevices, "getUserMedia").mockResolvedValue(stream);
  vi.spyOn(navigator.mediaDevices, "enumerateDevices").mockResolvedValue([
    { kind: "videoinput", deviceId: "front", groupId: "phone", label: "Front Camera" },
  ] as MediaDeviceInfo[]);
  window.webkit = {
    messageHandlers: {
      cardHost: {
        postMessage: async (message) => {
          const said = message as { type: string; view: View };
          if (said.type === "capture-view") view = said.view;
          return said.type === "capture-begin" ? { ok: true, id: 1 } : true;
        },
      },
    },
  };
  await import("../../ios/Infinitary/CardRuntime/cardHost");
});

afterEach(() => vi.restoreAllMocks());

test("a card that loads its own frame again closes the camera it had", async () => {
  await window.phoneCard.capture({ do: "front", front: true });
  await window.phoneCard.mount({
    body: BODY,
    theme: "dark",
    fill: [],
    readOnly: false,
    actions: [],
    width: "wide",
    capture: { offers: true, used: false },
  });
  await expect.poll(() => view.asking).not.toBeNull();
  // An ask takes Allow only once it was in view long enough to be read, so the press is made until it counts.
  await expect
    .poll(async () => {
      await window.phoneCard.capture({ do: "allow" });
      return view.on?.opening;
    })
    .toBe(false);
  expect(camera.readyState).toBe("live");

  await commands.evaluateInFrame({ title: "Card body" }, (() => location.reload()).toString());
  await expect.poll(() => camera.readyState).toBe("ended");
  expect(view.on).toBeNull();
});
