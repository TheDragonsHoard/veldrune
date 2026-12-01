import { useEffect, useState } from 'react';
import {
    fetchDownloadLink,
    fetchViewLinks,
    formatSize,
    isPreviewableImage,
    type Attachment,
} from './attachmentsApi';

interface AttachmentListProps {
    attachments: Attachment[];
}

/**
 * Photos show as thumbnails that open full size; other files show as named links
 * that download. Links are short-lived and fetched when the message is shown.
 */
export function AttachmentList({ attachments }: AttachmentListProps) {
    const [links, setLinks] = useState<Map<string, string>>(new Map());
    const [failed, setFailed] = useState(false);

    const images = attachments.filter((a) => isPreviewableImage(a.mime_type));
    const others = attachments.filter((a) => !isPreviewableImage(a.mime_type));
    const imageKey = images.map((a) => a.storage_path).join('|');

    useEffect(() => {
        if (!imageKey) return;
        let active = true;
        fetchViewLinks(imageKey.split('|'))
            .then((map) => {
                if (active) setLinks(map);
            })
            .catch(() => {
                if (active) setFailed(true);
            });
        return () => {
            active = false;
        };
    }, [imageKey]);

    async function openDownload(attachment: Attachment) {
        try {
            window.location.assign(await fetchDownloadLink(attachment));
        } catch {
            setFailed(true);
        }
    }

    return (
        <div className="attachments">
            {images.length > 0 && (
                <div className="attachments__images">
                    {images.map((a) => {
                        const url = links.get(a.storage_path);
                        return url ? (
                            <a
                                key={a.id}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="attachments__thumb"
                                title={`${a.file_name} (${formatSize(a.size_bytes)})`}
                            >
                                <img src={url} alt={a.file_name} loading="lazy" />
                            </a>
                        ) : (
                            <span key={a.id} className="attachments__thumb attachments__thumb--loading">
                                {a.file_name}
                            </span>
                        );
                    })}
                </div>
            )}

            {others.map((a) => (
                <button
                    key={a.id}
                    type="button"
                    className="attachments__file"
                    onClick={() => void openDownload(a)}
                >
                    <span className="attachments__file-name">{a.file_name}</span>
                    <span className="attachments__file-size">{formatSize(a.size_bytes)}</span>
                </button>
            ))}

            {failed && <span className="attachments__error">A file couldn't be opened. Try again.</span>}
        </div>
    );
}
