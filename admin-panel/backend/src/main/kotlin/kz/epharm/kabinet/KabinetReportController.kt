package kz.epharm.kabinet

import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import kz.epharm.shared.storage.MediaStorage
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile

/** The page of a task's receiver: opened by an unguessable link, without an account. */
@RestController
@RequestMapping("/api/kabinet/t/{token}")
class KabinetReportController(private val tasks: KabinetTasks, private val media: MediaStorage) {
    @GetMapping
    fun page(@PathVariable token: String): KabinetReportPageDto = tasks.page(token)

    @PostMapping("/photos")
    fun photo(@PathVariable token: String, @RequestPart file: MultipartFile): KabinetReportPageDto {
        tasks.requireOpen(token, forPhoto = true)
        if (file.size > MAX_BYTES) throw AppException(ErrorCode.VALIDATION_FAILED, "Фото больше 10 МБ", HttpStatus.BAD_REQUEST)
        val bytes = file.bytes
        val type = kind(bytes) ?: throw AppException(ErrorCode.VALIDATION_FAILED, "Нужно фото: JPG, PNG или WebP", HttpStatus.BAD_REQUEST)
        val url = media.upload(bytes, "image/$type", "task.${if (type == "jpeg") "jpg" else type}")
        return runCatching { tasks.addPhoto(token, url) }.onFailure { media.delete(url) }.getOrThrow()
    }

    @DeleteMapping("/photos/{index}")
    fun drop(@PathVariable token: String, @PathVariable index: Int): KabinetReportPageDto {
        media.delete(tasks.dropPhoto(token, index))
        return tasks.page(token)
    }

    @PostMapping
    fun report(@PathVariable token: String, @RequestBody request: KabinetReportRequest): KabinetReportPageDto = tasks.report(token, request)

    companion object {
        private const val MAX_BYTES = 10L * 1024 * 1024

        /** By the first bytes: the name and the type a browser sends are not trusted. */
        fun kind(b: ByteArray): String? = when {
            b.size > 3 && b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte() && b[2] == 0xFF.toByte() -> "jpeg"
            b.size > 8 && b[0] == 0x89.toByte() && String(b, 1, 3, Charsets.ISO_8859_1) == "PNG" -> "png"
            b.size > 12 && String(b, 0, 4, Charsets.ISO_8859_1) == "RIFF" && String(b, 8, 4, Charsets.ISO_8859_1) == "WEBP" -> "webp"
            else -> null
        }
    }
}
