# Twice-daily website monitoring

This public repository contains only a small monitor for two public websites.
It contains no website application source, credentials, or customer data.

- BarkParks: https://www.barkparks.dog
- BindiTails: https://binditails.com

GitHub Actions checks both sites at **02:17 and 14:17 UTC** each day, approximately
8:17 AM and 8:17 PM Central Standard Time. During Central Daylight Time these are
9:17 AM and 9:17 PM. GitHub may delay scheduled jobs; this is not continuous
monitoring and an outage can go undetected for about 12 hours.

The monitor expects HTTP 200 after HTTPS redirects, checks certificate trust and
expiration including a seven-day warning window, and measures response time.
It retries a failure up to three times. It does not test logins or site features.

Failures create an issue assigned to the repository owner. Repeated failures
update that issue; recovery closes it. The workflow also fails on an unsuccessful
check, so normal GitHub Actions failure notifications apply. Email delivery
depends on the owner's GitHub notification settings; issues and workflow results
remain available in GitHub regardless.

Standard GitHub-hosted Linux runners are free for public repositories. This
workflow uses no larger runners, paid services, secrets, uploaded artifacts, or
external packages. It is deliberately public so monitoring does not depend on
a private-repository minutes allowance.

Run locally with Node.js 22 or newer:

```text
node --test check-sites.test.cjs notify-issues.test.cjs
node check-sites.cjs
```

`report.json` is generated locally and excluded from Git. The workflow can also
be started manually from the Actions tab. GitHub automatically disables schedules
in public repositories after 60 days without repository activity; to keep the
checks active, this monitor's maintenance step records a monthly heartbeat.
