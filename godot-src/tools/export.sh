#!/bin/bash
# export the Godot project to ../build, store the engine gzip-compressed and add the unpack shim
set -e
cd /home/claude/godot/$1
OUT=/home/claude/godot/build_$1
rm -rf $OUT && mkdir -p $OUT
G=/home/claude/godot/Godot_v4.5.1-stable_linux.x86_64
timeout 300 $G --headless --import >/dev/null 2>&1 || true
timeout 600 $G --headless --export-release "Web" $OUT/index.html 2>&1 | grep -iE "error" | grep -v "include_filter\|exclude_filter" || true
cd $OUT && gzip -9 -f index.wasm && cp /home/claude/godot/build/wasm-gz.js . && sed -i 's#<script src="index.js"></script>#<script src="wasm-gz.js"></script>\n\t\t<script src="index.js"></script>#' index.html
ls -la $OUT
