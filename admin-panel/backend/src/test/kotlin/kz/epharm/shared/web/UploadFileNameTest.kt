package kz.epharm.shared.web

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.autoconfigure.ImportAutoConfiguration
import org.springframework.boot.autoconfigure.http.HttpMessageConvertersAutoConfiguration
import org.springframework.boot.autoconfigure.web.embedded.EmbeddedWebServerFactoryCustomizerAutoConfiguration
import org.springframework.boot.autoconfigure.web.servlet.DispatcherServletAutoConfiguration
import org.springframework.boot.autoconfigure.web.servlet.MultipartAutoConfiguration
import org.springframework.boot.autoconfigure.web.servlet.ServletWebServerFactoryAutoConfiguration
import org.springframework.boot.autoconfigure.web.servlet.WebMvcAutoConfiguration
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

/** A real Tomcat with the settings of application.yml: MockMvc does not apply Tomcat's upload limits. */
class UploadFileNameTest {
    @ImportAutoConfiguration(
        ServletWebServerFactoryAutoConfiguration::class,
        // Hands server.tomcat.* of application.yml to Tomcat; without it this upload is refused with 413.
        EmbeddedWebServerFactoryCustomizerAutoConfiguration::class,
        DispatcherServletAutoConfiguration::class,
        WebMvcAutoConfiguration::class,
        HttpMessageConvertersAutoConfiguration::class,
        MultipartAutoConfiguration::class,
    )
    class UploadApp

    @RestController
    class UploadEcho {
        @PostMapping("/upload-echo")
        fun upload(@RequestParam("file") file: MultipartFile): String = file.originalFilename!!.length.toString()
    }

    @Test
    fun `a file with the longest Russian name uploads`() {
        val name = "я".repeat(251) + ".pdf"
        val body = "--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"$name\"\r\n" +
            "Content-Type: application/pdf\r\n\r\nx\r\n--b--\r\n"
        SpringApplicationBuilder(UploadApp::class.java, UploadEcho::class.java)
            .run("--server.port=0", "--spring.profiles.active=upload-test").use { context ->
                val port = (context as ServletWebServerApplicationContext).webServer.port
                val request = HttpRequest.newBuilder(URI("http://127.0.0.1:$port/upload-echo"))
                    .header("Content-Type", "multipart/form-data; boundary=b")
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build()
                val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
                assertThat(response.statusCode()).isEqualTo(200)
                assertThat(response.body()).isEqualTo("255")
            }
    }
}
