package main

import (
	"bytes"
	"fmt"
	"html/template"
	"regexp"
	"time"
)

// The mails Tanaka sends, in Tanaka's voice. One layout: the logo, a card,
// one big button. Mail clients ignore most CSS, so the layout is tables with
// inline styles, dark like the app; the framework makes the plain-text part
// from this HTML.

// A block is one piece of a mail's body.
type mailBlock struct {
	Text   template.HTML
	Button *mailButton
	Facts  []mailFact
	Steps  []template.HTML
}

type mailButton struct{ Label, URL string }

type mailFact struct{ Label, Value string }

type mailView struct {
	Root    string
	Preview string
	Title   string
	Blocks  []mailBlock
	SignOff string
}

// say is a paragraph; values in it are escaped, the rest is Tanaka's.
func say(format string, values ...string) mailBlock {
	escaped := make([]any, len(values))
	for i, value := range values {
		escaped[i] = template.HTMLEscapeString(value)
	}
	return mailBlock{Text: template.HTML(fmt.Sprintf(format, escaped...))}
}

func button(label, url string) mailBlock {
	if url == "" {
		return mailBlock{}
	}
	return mailBlock{Button: &mailButton{label, url}}
}

func facts(pairs ...string) mailBlock {
	block := mailBlock{}
	for i := 0; i+1 < len(pairs); i += 2 {
		if pairs[i+1] != "" {
			block.Facts = append(block.Facts, mailFact{pairs[i], pairs[i+1]})
		}
	}
	return block
}

var mailLayout = template.Must(template.New("mail").Parse(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>{{.Title}}</title>
</head>
<body style="margin:0;padding:0;background:#1a1e2d;color:#f7f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">{{.Preview}}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1a1e2d" style="background:#1a1e2d;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
{{if .Root}}<tr><td align="center" style="padding-bottom:20px;">
<a href="{{.Root}}"><img src="{{.Root}}/icon-192.png" width="64" height="64" alt="Tanaka" style="display:block;border:0;border-radius:16px;"></a>
</td></tr>{{end}}
<tr><td bgcolor="#344061" style="background:#344061;border-radius:20px;padding:28px 28px 24px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:800;color:#f5978a;">{{.Title}}</h1>
{{range .Blocks}}
{{if .Text}}<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#f7f5f2;">{{.Text}}</p>{{end}}
{{with .Button}}<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 20px;"><tr>
<td bgcolor="#ea6672" style="background:#ea6672;background-image:linear-gradient(#f5978a,#ea6672);border-radius:999px;">
<a href="{{.URL}}" style="display:inline-block;padding:13px 26px;font-size:16px;font-weight:800;color:#1a1e2d;text-decoration:none;">{{.Label}}</a>
</td></tr></table>{{end}}
{{if .Facts}}<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;font-size:15px;line-height:1.5;">
{{range .Facts}}<tr><td style="padding:2px 14px 2px 0;color:#b4bacb;white-space:nowrap;vertical-align:top;">{{.Label}}</td><td style="padding:2px 0;color:#f7f5f2;font-weight:700;">{{.Value}}</td></tr>{{end}}
</table>{{end}}
{{if .Steps}}<ol style="margin:0 0 16px;padding-left:22px;font-size:16px;line-height:1.55;color:#f7f5f2;">{{range .Steps}}<li style="margin-bottom:6px;">{{.}}</li>{{end}}</ol>{{end}}
{{end}}
<p style="margin:18px 0 0;font-size:16px;line-height:1.5;color:#b4bacb;">{{.SignOff}}<br><strong style="color:#f5978a;">Tanaka!</strong></p>
</td></tr>
<tr><td align="center" style="padding:18px 8px 0;font-size:13px;line-height:1.5;color:#8d94a8;">
Tanaka sends this mail because of a change to your account. Never share your sign-in links, codes or passwords.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`))

func renderMail(view mailView) (string, error) {
	var out bytes.Buffer
	err := mailLayout.Execute(&out, view)
	return out.String(), err
}

// mailTime names a moment the way the mails show it.
func mailTime(at time.Time) string {
	return at.UTC().Format("2 January 2006, 15:04 UTC")
}

var (
	mailBrowsers = []struct {
		pattern *regexp.Regexp
		name    string
	}{
		{regexp.MustCompile(`Edg(A|iOS)?/`), "Edge"}, {regexp.MustCompile(`OPR/`), "Opera"},
		{regexp.MustCompile(`Firefox/|FxiOS/`), "Firefox"}, {regexp.MustCompile(`Chrome/|CriOS/`), "Chrome"},
		{regexp.MustCompile(`Safari/`), "Safari"},
	}
	mailSystems = []struct {
		pattern *regexp.Regexp
		name    string
	}{
		{regexp.MustCompile(`iPhone`), "iPhone"}, {regexp.MustCompile(`iPad`), "iPad"},
		{regexp.MustCompile(`Android`), "Android"}, {regexp.MustCompile(`Mac OS X|Macintosh`), "Mac"},
		{regexp.MustCompile(`Windows`), "Windows"}, {regexp.MustCompile(`CrOS`), "ChromeOS"},
		{regexp.MustCompile(`Linux`), "Linux"},
	}
)

// deviceName names a device like the signed-in devices list does
// (client/src/modules/devices.ts), such as "Safari on iPhone".
func deviceName(userAgent string) string {
	var browser, system string
	for _, candidate := range mailBrowsers {
		if candidate.pattern.MatchString(userAgent) {
			browser = candidate.name
			break
		}
	}
	for _, candidate := range mailSystems {
		if candidate.pattern.MatchString(userAgent) {
			system = candidate.name
			break
		}
	}
	switch {
	case browser != "" && system != "":
		return browser + " on " + system
	case browser != "":
		return browser
	case system != "":
		return system
	}
	return "Unknown device"
}
