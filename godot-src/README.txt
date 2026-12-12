Godot source for the Godot editions of the games (not served on the website: listed in .assetsignore).

backrooms/   Backrooms rebuilt in Godot 4.5.1 (Compatibility renderer, for the web). Open the folder in Godot 4.5.
             scripts/maze.gd     the endless maze of each level (walls, pits, crawl holes, lamps, the way out)
             scripts/builder.gd  builds 8x8-cell chunks as merged meshes with the lamps' light stored per vertex
             scripts/main.gd     player, monsters, items, Level 94's day and night, sound, menus, saves
             shaders/            room lighting, Level 94 grass, the spider's walk, Level 0's static exit
             assets/             textures and monster animations taken from the browser version; synthesized sounds
tools/export.sh  exports to the web (single-threaded template), stores the engine gzip-compressed (the host's
                 25 MB file limit) and adds wasm-gz.js, which unpacks it in the browser. The result goes in
                 games/backrooms-godot/ with index.html renamed game.html and the "Arcade" link added.

Test options on the web page: ?level=N starts level N (0-4); &t=S skips S seconds ahead; &monster=1 brings the
monster near; &god=1 nothing can kill you; &hold=1 the monster stays in view; &light=1 flashlight on.
