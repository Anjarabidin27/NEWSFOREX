@echo off
title Perbaiki & Sinkronisasi Otomatis Jam Windows (WIB)
echo ============================================================
echo   MEMPERBAIKI LAYANAN JAM WINDOWS (WIB / UTC+7)
echo ============================================================
echo.

net session >nul 2>&1
if %errorlevel% neq 0 (
  echo [GAGAL] File ini harus dijalankan sebagai Administrator!
  echo Caranya: Klik kanan file fix-jam-wib.bat -> pilih "Run as administrator".
  echo.
  pause
  exit /b 1
)

echo [1/5] Menyetel zona waktu ke WIB (SE Asia Standard Time)...
tzutil /s "SE Asia Standard Time"

echo [2/5] Mengubah Windows Time (w32time) menjadi Automatic...
sc.exe config w32time start= auto

echo [3/5] Menjalankan layanan Windows Time...
net start w32time >nul 2>&1

echo [4/5] Mengatur server NTP Indonesia & Microsoft...
w32tm /config /manualpeerlist:"time.windows.com,0x9 0.id.pool.ntp.org,0x9 1.id.pool.ntp.org,0x9" /syncfromflags:manual /reliable:YES /update
w32tm /resync /force

echo [5/5] Membuat tugas otomatis sync jam setiap kali laptop/PC login...
schtasks /Create /TN "AutoSyncJamWIB" /SC ONLOGON /RL HIGHEST /F /TR "cmd /c timeout /t 8 /nobreak >nul & net start w32time >nul 2>&1 & w32tm /resync /force"

echo.
echo [SELESAI] Jam Windows sekarang:
time /t
date /t
echo.
echo Catatan: Jika setelah komputer mati total jamnya tetap mundur sebelum internet nyala,
echo kemungkinan baterai CMOS (CR2032) di motherboard sudah lemah dan perlu diganti.
echo Namun dengan script ini, begitu internet nyambung jam akan otomatis sinkron lagi.
pause
