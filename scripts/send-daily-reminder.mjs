import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { countSharesFor, loadYesterdayShares, reminderMessage } from "./reminder-message.mjs";
import { reminderRunState } from "./reminder-schedule.mjs";

const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!serviceAccountJson) throw new Error("FIREBASE_SERVICE_ACCOUNT secret is required.");

initializeApp({ credential: cert(JSON.parse(serviceAccountJson)) });

const db = getFirestore();
const messaging = getMessaging();
const appUrl = "https://jesusheart-app.github.io/jesus-heart2/?open=today-word";
const forceSend = process.env.FORCE_SEND === "true";

const runState = reminderRunState();
const dateKey = runState.dateKey;

if (!forceSend && !runState.shouldSend) {
  console.log(`Reminder skipped for ${dateKey}: ${runState.reason}.`);
  process.exit(0);
}

const dispatchReference = db.collection("notificationDispatches").doc(dateKey);

if (!forceSend && (await dispatchReference.get()).exists) {
  console.log(`Reminder already sent for ${dateKey}.`);
  process.exit(0);
}

const devicesSnapshot = await db.collection("notificationDevices")
  .where("enabled", "==", true)
  .get();
const devices = devicesSnapshot.docs
  .map((device) => ({
    reference: device.ref,
    token: device.get("token"),
    uid: device.get("uid")
  }))
  .filter((device) => typeof device.token === "string" && device.token.length > 0);

if (devices.length === 0) {
  console.log("No notification devices are registered.");
  process.exit(0);
}

let rooms = [];
try {
  rooms = await loadYesterdayShares(db, dateKey);
} catch (error) {
  // 개수를 세지 못해도 알림 자체는 기본 문구로 보냅니다.
  console.log(`Share count unavailable: ${error.code || error.name}.`);
}
let successCount = 0;
let failureCount = 0;
const invalidDeviceReferences = [];
const failureCodes = new Map();

for (let index = 0; index < devices.length; index += 500) {
  const batch = devices.slice(index, index + 500);
  const response = await messaging.sendEach(batch.map((device) => ({
    token: device.token,
    notification: {
      title: "예수마음 알림",
      body: reminderMessage(countSharesFor(device.uid, rooms))
    },
    webpush: {
      fcmOptions: { link: appUrl },
      notification: {
        icon: "https://jesusheart-app.github.io/jesus-heart2/notification-icon-192.png",
        badge: "https://jesusheart-app.github.io/jesus-heart2/notification-badge-96.png",
        tag: `daily-word-${dateKey}`
      }
    }
  })));

  successCount += response.successCount;
  failureCount += response.failureCount;
  response.responses.forEach((result, responseIndex) => {
    const code = result.error?.code;
    if (code) failureCodes.set(code, (failureCodes.get(code) || 0) + 1);
    if (code === "messaging/registration-token-not-registered" ||
        code === "messaging/invalid-registration-token") {
      invalidDeviceReferences.push(batch[responseIndex].reference);
    }
  });
}

for (let index = 0; index < invalidDeviceReferences.length; index += 450) {
  const cleanup = db.batch();
  invalidDeviceReferences.slice(index, index + 450)
    .forEach((reference) => cleanup.delete(reference));
  await cleanup.commit();
}

if (!forceSend && successCount > 0) {
  await dispatchReference.set({
    sentAt: FieldValue.serverTimestamp(),
    successCount,
    failureCount
  });
}

if (failureCodes.size > 0) {
  console.log(`Failure codes: ${JSON.stringify(Object.fromEntries(failureCodes))}`);
}
console.log(`Sent ${successCount}; failed ${failureCount}; removed ${invalidDeviceReferences.length}.`);

if (!forceSend && successCount === 0) {
  throw new Error("No notifications were accepted; the next scheduled run will retry.");
}
