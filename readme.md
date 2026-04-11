## 📋 Project Overview: "LINE Geo-Tracker Mini App"

### **What is this system for?**

This is an **internal workforce management tool** designed for department heads to monitor field staff. It eliminates the need for external GPS tracking hardware by using the staff's own smartphones via the LINE app.

### **Key Functions:**

1.  **Identity Verification:** Uses LINE Login (LIFF) to identify employees without manual passwords.
2.  **Visual Proof:** Captures photos from the camera at each site.
3.  **Location Tagging:** Uses high-accuracy GPS coordinates for every action.
4.  **Route Mapping:** Connects individual check-in points to draw a "Travel Path" for the day.
5.  **Local Privacy:** All data (photos and coordinates) are stored on your **Local Server** (not a public cloud), managed by **Pangolin** for secure HTTPS access.

### **Working Flow (Step-by-Step):**

1.  **Staff Starts:** Opens the LINE Mini App -> App gets LINE ID -> Staff clicks "Start Work" -> Takes a photo -> App sends GPS + Image to the Local Server.
2.  **During the Day:** Every time the staff moves to a new site, they click "Check-in" -> Take a photo -> Data is logged.
3.  **Staff Finishes:** Staff clicks "End Work" -> Final location is logged.
4.  **Manager Views:** You log in to the Dashboard -> Select an employee and date -> The system fetches all points from **PostgreSQL** -> **Leaflet.js** draws a blue line (Polyline) connecting all points on a map.

---

## 🛠 Phase-by-Phase English Prompts

### **Phase 1: Infrastructure & Database (The Foundation)**

**Goal:** Setup Docker, Bun, Hono, and the Drizzle Schema.

> **Prompt:**
> "Please scaffold a backend project using **Bun** and **Hono** running on **Docker Compose**.
>
> 1. Create a `docker-compose.yml` including **PostgreSQL 16**, **MinIO** (for object storage), and the **Bun API** container.
> 2. Define a **Drizzle ORM** schema in `db/schema.ts` for PostgreSQL with the following tables:
>    - **employees**: `id` (Text, PK using LINE User ID), `name` (Text), `department` (Text), `role` (Text, default: 'staff').
>    - **check_ins**: `id` (Serial, PK), `employeeId` (Text, FK to employees.id), `lat` & `lng` (Double Precision), `imageKey` (Text), `note` (Text), `type` (Text: START, CHECKPOINT, END), and `createdAt` (Timestamp, defaultNow).
> 3. Provide the `db/index.ts` for connection and a `.env` template for all credentials."

---

### **Phase 2: Image Processing & API Logic (The Engine)**

**Goal:** Handle photo uploads, resizing with Sharp, and saving to MinIO.

> **Prompt:**
> "Continue the Hono project by implementing the `/api/check-in` endpoint:
>
> 1. The endpoint should accept `FormData`: `image` (File), `lat`, `lng`, `userId`, `type`, and `note`.
> 2. Use the **Sharp** library to process the image: resize to a max width of 1024px and convert to **.webp** format (quality 80) to save space.
> 3. Upload the processed image to **MinIO** in the path: `uploads/{userId}/{date}/{filename}.webp`.
> 4. Save the GPS coordinates and the `imageKey` (MinIO path) into PostgreSQL using **Drizzle**.
> 5. Create a GET endpoint `/api/route/:userId` that returns all check-in points for a specific user, sorted by `createdAt` ascending."

---

### **Phase 3: Frontend Development (The Staff App)**

**Goal:** Create the LINE interface using React, TanStack Query, and LIFF.

> **Prompt:**
> "Create a Frontend using **React (Vite)** with **Shadcn/UI** and **Tailwind CSS**:
>
> 1. Integrate **@line/liff** to retrieve the `userId` of the logged-in staff.
> 2. Use **TanStack Query** to handle the mutation (POST request) to the `/api/check-in` endpoint.
> 3. Build a UI featuring:
>    - Large buttons for 'Start Work', 'Check-in', and 'End Work'.
>    - A camera trigger using `<input type='file' capture='camera'>`.
>    - Automatic GPS fetching using the Geolocation API.
> 4. Use the `browser-image-compression` library to compress the image on the client-side before uploading (limit to 500KB)."

---

### **Phase 4: Admin Dashboard (The Route Viewer)**

**Goal:** Display the travel path on a map using Leaflet.js.

> **Prompt:**
> "Develop an Admin Dashboard within the React app for managers:
>
> 1. Use **TanStack Query** to fetch data from `/api/route/:userId` (allow filtering by date).
> 2. Integrate **Leaflet.js** to display the map:
>    - Place **Markers** at each check-in coordinate. Clicking a marker should show the photo from MinIO.
>    - Draw a **Polyline** connecting all points in chronological order to show the 'Travel Route'.
> 3. Use **date-fns** to provide a date picker for viewing historical data."

---

---

## 🛠️ การตั้งค่าทางเทคนิค & การบำรุงรักษา (Technical Configuration)

หากต้องการตั้งค่าระบบใหม่ หรือย้ายเครื่องเซิร์ฟเวอร์ โปรดตรวจสอบการตั้งค่าดังนี้:

### 1. ตัวแปรแวดล้อม (Environment Variables)
ในไฟล์ `frontend/.env` จะต้องมีข้อมูลดังนี้:
- `VITE_LIFF_ID`: ไอดีของ LINE LIFF App
- `VITE_ORS_API_KEY`: API Key จาก [OpenRouteService (ORS)](https://openrouteservice.org/) เพื่อใช้ในการลากเส้นทางตามถนนจริงบนแผนที่หน้า Admin

### 2. การตั้งค่าเซิร์ฟเวอร์ (Nginx Optimization)
เพื่อให้รองรับรูปถ่ายความละเอียดสูงจาก iPhone/Android ในไฟล์ Config ของ Nginx จะต้องเพิ่มบรรทัดดังนี้:
```nginx
server {
    ...
    client_max_body_size 50M; # สำคัญ: เพื่อไม่ให้การอัปโหลดรูปล้มเหลว
    ...
}
```

### 3. ขั้นตอนการใช้งานสำหรับพนักงาน (Staff App Note)
เนื่องจากระบบมีการดึงพิกัด GPS แบบ **High Accuracy** เพื่อความแม่นยำสูงสุด:
1. เมื่อพนักงานกดปุ่ม "เริ่มงาน" หรือ "เช็คอิน" ระบบจะใช้เวลาประมาณ 5-10 วินาทีในการระบุพิกัดที่แม่นยำ
2. เมื่อระบบระบุพิกัดเสร็จ ปุ่ม "เปิดอุปกรณ์ถ่ายภาพ" จะปรากฏขึ้นเพื่อให้ถ่ายรูป
3. หากสัญญาณ GPS อ่อน ระบบจะสลับไปใช้สัญญาณ Wi-Fi/Cellular โดยอัตโนมัติเพื่อให้ใช้งานต่อไปได้

---

### 💡 Final Tips for you:

- **Run Phase 1 first** to make sure your Docker containers are healthy.
- Once the DB is up, run `bunx drizzle-kit push:pg` to sync your schema.
- **Pangolin Setup:** Ensure your Pangolin tunnel points to the **API port (6006)** and has a valid SSL certificate. LINE will block the app if it sees an invalid certificate or plain HTTP.
