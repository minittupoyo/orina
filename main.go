package main

import (
	"log"
	"os"

	"github.com/egoist/mygo"
)

// Device is callable from the frontend.
type Device struct{}

// Name returns the host name, shown as the device in Jellyfin.
func (Device) Name() string {
	name, err := os.Hostname()
	if err != nil || name == "" {
		return "Desktop"
	}
	return name
}

func main() {
	mygo.Bind(Device{})

	mygo.App.WhenReady(func() {
		mygo.NewWindow(mygo.WindowOptions{
			Title:           "Orina",
			Width:           1280,
			Height:          800,
			MinWidth:        720,
			MinHeight:       520,
			BackgroundColor: "light-dark(#fef7ff, #141218)", // --surface in src/style.css
			StateKey:        "main",
			URL:             "/",
		})
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
