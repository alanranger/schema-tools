' Scheduled task launcher: blog-schema-daily once, hidden (no console flash).
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "G:\Dropbox\alan ranger photography\Website Code\Schema Tools"
sh.Run "node scripts\blog-schema-daily.mjs", 0, True