if(!window.location.hash){
    window.location.hash = "Home";
}

const SettingsButton = document.getElementById("SettingsButton");

SettingsButton.addEventListener("click", () =>{
    window.location.hash = "Settings";
})

const HomeButton = document.getElementById("HomeButton");

HomeButton.addEventListener("click", () =>{
    window.location.hash = "Home"
})

const AboutButton = document.getElementById("AboutButton");

AboutButton.addEventListener("click", () =>{
    window.location.hash = "About"
})

const contactForm = document.getElementById("ContactForm");
const sendMailButton = document.getElementById("SendMailButton");
const formStatus = document.getElementById("FormStatus");

contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (window.location.protocol === "file:") {
        formStatus.textContent = "Please open this site through a web server (like Live Server or a hosted URL) to send emails directly.";
        formStatus.className = "form-status error";
        return;
    }

    sendMailButton.disabled = true;
    sendMailButton.textContent = "Sending...";
    formStatus.textContent = "";
    formStatus.className = "form-status";

    try {
        const response = await fetch("https://formsubmit.co/ajax/Biyk6928@gmail.com", {
            method: "POST",
            headers: {
                "Accept": "application/json"
            },
            body: new FormData(contactForm)
        });

        const data = await response.json();

        if (response.ok && (data.success === "true" || data.success === true)) {
            formStatus.textContent = "Message sent successfully!";
            formStatus.className = "form-status success";
            contactForm.reset();
        } else {
            formStatus.textContent = data.message || "Could not send message. Please try again.";
            formStatus.className = "form-status error";
        }
    } catch (error) {
        formStatus.textContent = "Failed to send message. Please check your connection and try again.";
        formStatus.className = "form-status error";
    } finally {
        sendMailButton.disabled = false;
        sendMailButton.textContent = "Send Mail";
    }
});
