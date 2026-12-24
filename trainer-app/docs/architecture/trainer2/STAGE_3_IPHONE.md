# iPhone Safari qualification

Use a disposable Windows PostgreSQL 17 fixture with the local app dependencies installed. This drill requires explicit fixture authorization. It never needs production credentials. Run from trainer-app in the candidate worktree. Keep any other Next development server out of this worktree.

1. Arrange private, trusted HTTPS forwarding to the development computer through an existing access-controlled connection. Use a dedicated test origin and a valid iPhone-trusted certificate. Keep the app and database bound to loopback. Never share a development server publicly. If private connectivity is unavailable, stop here.
2. Set `$env:TRAINER2_DEVICE_ORIGIN` to the exact HTTPS origin without a trailing slash. Run `.\node_modules\.bin\tsx.cmd scripts/trainer2/stage3-journey.ts --iphone`. The runner prints the generated loopback app address, temporary synthetic passcode and stop-file path. Forward only the app port, preserving the browser Origin. Do not forward PostgreSQL. Confirm the origin and synthetic program before logging.
3. Open the printed sign-in page in Safari. Keep personal credentials and real workout data out of the fixture. Check that the program name indicates synthetic data. This session expires after the runner's 15-minute window. Create the printed stop file to end earlier. Confirm cleanup before any rerun and disconnect forwarding.

## One ordinary workout

- Resume the open upper-body workout. Check load, exercise order, previous sets, rest defaults and the selected logging preferences. Note any unexpected tap or change in units.
- Log reps and a fractional load one-handed. Verify the keyboard leaves the primary action reachable. Check suggested RIR, explicitly change it once, and confirm timer and next-set selection.
- Put one exercise off, skip a set, add a set and jump back. Verify the retained draft and order. Try a replacement, then check its measurement convention.
- Lock the screen during rest. Return after a minute. Verify elapsed time. Background Safari with a draft and reopen. Test a brief network interruption and retry once on reconnection. Confirm one saved result.
- Finish, inspect the recap and correction, then reopen Program. Verify previous sessions and settings survived. Test the JSON download in Files. Record iOS version, device, candidate identity, pass/fail per step and any blocked action. Do not include passcodes or session cookies in evidence.
